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

const BUILD = "2026-12-19T12:49:04.744Z";
const PRECACHE = ["/","/assets/AdminPage-C97jcdXU.js","/assets/AdminTabs-BxsjbR8_.js","/assets/AiKeys-CwrKhFTF.js","/assets/AnalysisBoard-Dedhnj-q.js","/assets/ApiAccess-D_5DZQge.js","/assets/AppLauncher-CzqmKnem.js","/assets/Arc-D-Z7iwl5.js","/assets/Assessment-ddER0lB3.js","/assets/AssessmentGrade-KqUQBOoe.js","/assets/AssessmentList-BxYJrnqG.js","/assets/Assistant-Bw0u6nxB.js","/assets/AttendanceCleanup-C1b_tKwP.js","/assets/AttendanceUpload-raJwtdrA.js","/assets/AttestSettings-CPjzqwR5.js","/assets/Attestation-3wYf9JbQ.js","/assets/AuditPhotos-4VQOkj-o.js","/assets/AuditTable-Cb4t8Q9p.js","/assets/Audits-mBLrfx_7.js","/assets/BackButton-Cvg4FK_x.js","/assets/BoardHero-DGUAyT5c.js","/assets/BolimsModal-Dvn9fuwJ.js","/assets/Brak-DTTevern.js","/assets/BrigadirProfile-DJpey5rC.js","/assets/BrigadirsKpi-B9BB5Gz1.js","/assets/Broadcast-C3a3aq6M.js","/assets/BroadcastReceivers-BxxXGmkL.js","/assets/BroadcastRecord-BAqCJqXt.js","/assets/CatLockNotice-SX4oJWSn.js","/assets/CategoryLegendModal-Cbox13XY.js","/assets/CellConcerns-BJzonSnk.js","/assets/CellDetails-DiK3XwMF.js","/assets/CellFormModal-BLwKXuTo.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-B-fz135p.js","/assets/Cells-D7xkO762.js","/assets/ColumnFilter-CHCqfSNL.js","/assets/ColumnsPicker-Bu844gyv.js","/assets/CommentsModal-CUMD6ufk.js","/assets/ComparisonTable-BZ2GA2-z.js","/assets/Concerns-LoLIvb7d.js","/assets/ConcernsPieces-qEdYYWAh.js","/assets/ConnectClaude--7ysHhZx.js","/assets/ContainerBolims-FfhU3pQx.js","/assets/ContainerFlow-Clkra8_y.js","/assets/ContainerTotalsCard-dy9FSemZ.js","/assets/Containers-D_q_zbMU.js","/assets/CountStepper-CWSUjwkD.js","/assets/Daily-DpJ0LVY2.js","/assets/DataSources-BZZiHgiI.js","/assets/DataTable-BZZp1u9k.js","/assets/DateRangePicker-BA9fb-s4.js","/assets/DayReportView-Gf8MsEzp.js","/assets/DayStepper-Dmo0Ixej.js","/assets/DayStrip-BVoO0ykQ.js","/assets/DbBackup-DdsFR43r.js","/assets/Defects-DE8DQZxC.js","/assets/DifferenceBreakdown-CW8iW9Om.js","/assets/DocAudit-BKE1SLjL.js","/assets/DoneNoteModal-BcbAWOiM.js","/assets/Downtime-Dq6H75U7.js","/assets/Education-Dc-aG-Z7.js","/assets/EducationGuide-BbDKvxzs.js","/assets/EducationLesson-CWLzk47z.js","/assets/EmptyState-CzfE9bFg.js","/assets/Equipment-Jexydi84.js","/assets/EquipmentClean-CPCKCB-e.js","/assets/Exam-CGgz6voJ.js","/assets/ExamAdmin-B6pUtfU2.js","/assets/Factories-BvztOcTQ.js","/assets/FactorySelect-DCSKSnDx.js","/assets/Gamification-riAdBDRC.js","/assets/GroupBadge-DMH3E16G.js","/assets/HeatmapChart-DIEnej5p.js","/assets/HourlyContainers-0O3eSwx9.js","/assets/HubSettings-B6TEKrOs.js","/assets/HubTaskDetail-DfllVzlw.js","/assets/HubTasks-7jSFqjwk.js","/assets/IdleCell-CgL08EsZ.js","/assets/IdleOwners-DFlS91U8.js","/assets/IdleSolutions-DS6SZtt_.js","/assets/KPICard-bt4SYKPG.js","/assets/Kaizen-Cv6qmxgQ.js","/assets/Kelish-BbrSQxN_.js","/assets/Kitchen-m1hNSlTG.js","/assets/KpiBits-gB9SuzNf.js","/assets/KpiDeltaCard-Cy_9CBno.js","/assets/KruAudits-BhxqQIqB.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-Bg4p0TiH.js","/assets/Layout-uNjVl_CA.js","/assets/LeaderAppeal-tGxMsm1t.js","/assets/LeaderDailyTasks-ih8dpeft.js","/assets/LeaderDayReport-DND2ppYc.js","/assets/LeaderNotCounting--V_8J9ku.js","/assets/LeaderTasksAdmin-DN-pOcdM.js","/assets/LeaderUnitReport-C5yjquKN.js","/assets/Leaderboard-BQBktCjN.js","/assets/Leaders-C3k1mVgs.js","/assets/LeadersKpi-DQ8bmDIm.js","/assets/Lightbox-BfJcPZyo.js","/assets/LiveOverview-BXvSjamP.js","/assets/Login-ifCFjK1E.js","/assets/Logs-s0izB-_n.js","/assets/LostWorkers-DyGUkgGw.js","/assets/Meter-BJxza3cD.js","/assets/NotFound-A8x7oBqm.js","/assets/Notifications-R9VDMS3i.js","/assets/NotionTasks-XVSfTPHy.js","/assets/NotionTrackerSettings-UXJFySEq.js","/assets/Ontime-UAzpj9vN.js","/assets/OrgChart-CBM5eirj.js","/assets/Ovens-Cv0C8PhA.js","/assets/OvensSettings-D95lzHX_.js","/assets/Overview-kBz6sc6A.js","/assets/OwnerChip-aPyHvY3_.js","/assets/Pagination-C1kVl9AL.js","/assets/People-Oss49H-K.js","/assets/PerenaladkaFactTable-DNvA_GXk.js","/assets/Permissions-CZrwsDtA.js","/assets/PersonCard-BF8OsiKf.js","/assets/PersonTests-BuHC8fL3.js","/assets/PersonTile-DyRyXaK-.js","/assets/PlanFulfillment-CpVBfTi4.js","/assets/Production-D3Tlwllo.js","/assets/ProductionUpload-BeKCz7Rl.js","/assets/Profile-RP1PHLDD.js","/assets/ProfileAvatar-CKu2g1ps.js","/assets/ProfilesManagement-DSGTA38-.js","/assets/ProofCamera-DnZR0t5O.js","/assets/ProofPhoto-BLLP5U30.js","/assets/QtyCell-Chjf_8Kg.js","/assets/Quality-Dl--li_O.js","/assets/RawRows-CqdSSANW.js","/assets/Reports-LVFKtHlf.js","/assets/RequestStateChip-BISTTVb2.js","/assets/RichTextEditor-CcR6fewp.js","/assets/RoundTimes-C7SDDNbV.js","/assets/SaveState-7SQu5k9m.js","/assets/SdPanelSettings-Cogt1Acf.js","/assets/SearchInput-C5cWSU1L.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-DHYAjF6L.js","/assets/ShiftDaily-D1ii29OY.js","/assets/ShiftTimes-Ct4oXufe.js","/assets/SkuDetails-CZv3A6Z4.js","/assets/SkuHistory-CzP-QOhK.js","/assets/Skus-Pn-xqpKc.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-F7vGqZnD.js","/assets/Staff-DfDiCKLa.js","/assets/StaffListAtCheck-DfP0foNT.js","/assets/StatusBadge-BjWSO0aT.js","/assets/StatusBandsModal-FWQo8ruA.js","/assets/TargetGoal-DsQq0L-B.js","/assets/Targets-C6FL6WVy.js","/assets/TaskerResults-Bk_AQ1PI.js","/assets/TaskerSettings-B_rC37xD.js","/assets/Tasks-sLS7Ab7A.js","/assets/TechAnalytics-Dku9gtr6.js","/assets/TechArchive-DqKcDm6O.js","/assets/TechCells-CIUMD5zR.js","/assets/TechEntry-D4jf3G4k.js","/assets/TechJournal-DrEhcrlg.js","/assets/TechProblems-1KUfyIOk.js","/assets/TechReport-FonvUZ_Z.js","/assets/TechRooms-DSlw8joy.js","/assets/TechStandards-DOPyj0Mp.js","/assets/TelegramClaude-CWY1prPk.js","/assets/TestProfiles-C8b6Q68A.js","/assets/TgProfile-DnRTPBjt.js","/assets/TimeWheelPicker-C3N5OleZ.js","/assets/Tooltip-CltzdaQA.js","/assets/TranslationsEditor-sM-kmSvA.js","/assets/TrelloAnalytics-CpQO3jGd.js","/assets/TrelloSettings--qtKocab.js","/assets/TrendChart-JtJsdml5.js","/assets/TripleSpeedometer-D6SoezTA.js","/assets/Trudoyomkost-C-OsMkUf.js","/assets/UploadDropzone-be9MgjtE.js","/assets/UsersActivity-DqqQAFR2.js","/assets/UsersManagement-DYs3ttH2.js","/assets/VerifixPage-DKNHX-PL.js","/assets/VerifixParity-quxrGsuR.js","/assets/VfxApiMap-CJJor0Bv.js","/assets/VfxDictionaries-BtZ3i-jE.js","/assets/VfxEmployees-CHaJmIhU.js","/assets/VfxHrMoves-CJedHGU2.js","/assets/VfxJobs-CdX0btx6.js","/assets/VfxPhoto-B8tYGO9J.js","/assets/VfxShifts-Cz6DMRw0.js","/assets/VfxState-CDhTsr-g.js","/assets/VfxTimebooks-1AxDjnuZ.js","/assets/VfxTimesheet-ezZ16Bos.js","/assets/WatchProgress-B6hL3Wym.js","/assets/WebLogin-DRYVz8Gy.js","/assets/WeightsEditor-CKPVTYHQ.js","/assets/WorkersAttendance-CC6gk_dV.js","/assets/WorkersComposition-BiR4Y6hZ.js","/assets/WorkersMovements-DHI4ogzs.js","/assets/WorkersPage-BH8oK236.js","/assets/Zagruzka-C4PtSw94.js","/assets/ZagruzkaCell-xe97Lr1W.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-CA4wmCug.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-B-VKFmSI.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-Q4LajaAW.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-CTWgbuJH.js","/assets/broadcastTree-CDJB7jjs.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-D2B8gBuH.js","/assets/cellMoveRefusal-C-Lt7C31.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-C1__BhD7.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-7R6f-UQK.js","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-UECocDHa.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-D56yPHiM.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-DEexX3DP.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-BnkJOv5H.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-Dgh8hrni.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-euO8afpA.js","/assets/index-z0CLqQx3.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil--9TkdvrZ.js","/assets/kundalik-kaizen-ClM-6uP5.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C7o-MQRy.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-C-iVuprX.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DOtmoUGq.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-_ZG_eUvW.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-5I422W0Y.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DHXrvFIm.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-DTgqreto.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-DYj-4Kdp.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BePrlPFI.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-_MQNw1IH.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-SMUm9d0n.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-eEMgRaLh.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-bCVVmi00.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-CmoFrIAF.js","/assets/useMutation-DQbn-e7U.js","/assets/useOpenParam-UvyfFJ9W.js","/assets/useStatusBands-BxEI3Sk1.js","/assets/useUrlScope-mODdQMJQ.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-Cp3z-lr3.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BryM2sPa.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz_cyrl-BgPOulNR.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-CXNzw-7A.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-BRjXWe-k.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DYBgq30p.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-Cz1gqFrf.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
