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

const BUILD = "2026-12-12T13:33:15.025Z";
const PRECACHE = ["/","/assets/AdminPage-DknJypyV.js","/assets/AdminTabs-vctK3HVC.js","/assets/AiKeys-CePApsr2.js","/assets/AnalysisBoard-BkGQpiji.js","/assets/ApiAccess-Bd30r7Eu.js","/assets/AppLauncher-eGNyy3Jg.js","/assets/Arc-CA3ukI9h.js","/assets/Assessment-BLhsSJR4.js","/assets/AssessmentGrade-C5FM3a5m.js","/assets/AssessmentList-BE3cXWFS.js","/assets/Assistant-Df5WpCPL.js","/assets/AttendanceCleanup-u7NMJnUd.js","/assets/AttendanceUpload-W_TK3t6A.js","/assets/AuditTable-DAbsNyD_.js","/assets/Audits-BHO1Y1q8.js","/assets/BolimsModal-CT_gAKac.js","/assets/Brak-BV9JiPUB.js","/assets/BrigadirProfile-g7puHxUO.js","/assets/BrigadirsKpi-CNax6Yme.js","/assets/Broadcast-CJNuVBFL.js","/assets/BroadcastReceivers-BI0ItYf2.js","/assets/BroadcastRecord-7EESezGB.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-XT5iBi2E.js","/assets/CategoryLegendModal-BnDR5Fz7.js","/assets/CellConcerns-DPonqHfp.js","/assets/CellDetails-C32Iefg9.js","/assets/CellFormModal-vxtdXsUV.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-PCN-5nOI.js","/assets/Cells-tsVrgsXJ.js","/assets/ColumnFilter-DBig3DTL.js","/assets/ColumnsPicker-DxJ4wpZC.js","/assets/CommentsModal-BB52LpZO.js","/assets/ComparisonTable-CpyAapZ9.js","/assets/Concerns-b8WX4Z11.js","/assets/ConcernsPieces-CR2z-UKV.js","/assets/ContainerBolims-T4xOZ6y3.js","/assets/ContainerFlow-BGvcyVWp.js","/assets/ContainerTotalsCard-Czufp_2U.js","/assets/Containers-D_BmWsyP.js","/assets/CountStepper-2Vhy1502.js","/assets/Daily-DhGiC6K8.js","/assets/DataSources-BUBHDk2E.js","/assets/DataTable-DyM9FPwJ.js","/assets/DateRangePicker-DnfKDFHo.js","/assets/DayReportView-D23j4tJ7.js","/assets/DayStepper-kdAWiD9F.js","/assets/DayStrip-BHnjWnG8.js","/assets/DbBackup-BnZlx3ez.js","/assets/Defects-9QviQIUI.js","/assets/DemoWorld-Do4cKueb.js","/assets/DifferenceBreakdown-CAeMGAXV.js","/assets/DocAudit-Biq8GVfV.js","/assets/DoneNoteModal-BpKbZ4m_.js","/assets/Downtime-CjxidO70.js","/assets/Education-CGk58iVP.js","/assets/EducationGuide-CsZfAZD5.js","/assets/EducationLesson-C99c0uJ0.js","/assets/EmptyState-DbS2paCi.js","/assets/Equipment-CiHYNqBd.js","/assets/EquipmentClean-DOWsMg3b.js","/assets/Exam-CuFnmUvO.js","/assets/ExamAdmin-xP26Ku7z.js","/assets/Factories-CFXlMH3_.js","/assets/FactorySelect-BXvwjfew.js","/assets/Gamification-Dt1uS7ge.js","/assets/GroupBadge-Ca0RK_5J.js","/assets/HeatmapChart-C4KiVpM1.js","/assets/HourlyContainers-CKFq3NM_.js","/assets/HubSettings-Bu73bdKE.js","/assets/HubTaskDetail-Dw2Crp79.js","/assets/HubTasks-BzqHgHa4.js","/assets/IdleCell-Cg26EYs8.js","/assets/IdleOwners-CsCpUlyO.js","/assets/IdleSolutions-CjmR5QyJ.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Cs-uNlYQ.js","/assets/Kelish-BuuNHt-K.js","/assets/Kitchen-CM0T4STP.js","/assets/KpiBits-c38pwkqI.js","/assets/KpiDeltaCard-CyL0r6x2.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-DflK6-Id.js","/assets/Layout-B9KwJIBM.js","/assets/LeaderAppeal-BpcFBgkk.js","/assets/LeaderDailyTasks-B9VOK5Wb.js","/assets/LeaderDayReport-BkSUhWH2.js","/assets/LeaderNotCounting-AhOKviqa.js","/assets/LeaderTasksAdmin-BKk5Hs6h.js","/assets/LeaderUnitReport-BNEUuBfM.js","/assets/Leaderboard-BHEqSyGJ.js","/assets/Leaders-w5yMeYvL.js","/assets/LeadersKpi-III3UOkf.js","/assets/Lightbox-D1nP3IqH.js","/assets/LiveOverview-qZfXKau4.js","/assets/Login-CLxVAfsL.js","/assets/Logs-l4KbsDlI.js","/assets/LostWorkers-CAW4Enjd.js","/assets/Meter-DNkCt9Vr.js","/assets/NotFound-V9ERju-D.js","/assets/Notifications-Bo-ClvBD.js","/assets/NotionTasks-DU2SDfBA.js","/assets/NotionTrackerSettings-BxfFKBWR.js","/assets/Ontime-B20Myh6u.js","/assets/OrgChart-CzBm9H0r.js","/assets/Ovens-BSwlWSgK.js","/assets/OvensSettings-DufsauCg.js","/assets/Overview-B6K0njXC.js","/assets/OwnerChip-BUCxfeAM.js","/assets/Pagination-DfWrOd85.js","/assets/People-X1Sqn3M0.js","/assets/PerenaladkaFactTable-BiXUO3Lq.js","/assets/Permissions-DKoLveBy.js","/assets/PersonCard-DLBuV58s.js","/assets/PersonTile-Bu4-72Wj.js","/assets/PlanFulfillment-BDIV4fIW.js","/assets/Production-DRsyzHgq.js","/assets/ProductionUpload-DZiu9G8u.js","/assets/Profile-CTKFrBEN.js","/assets/ProfileAvatar-BaiLaOfY.js","/assets/ProfilesManagement-DtFRBrKl.js","/assets/ProofCamera-CHMKYUz-.js","/assets/ProofPhoto-Cj7yy7Kl.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-hyYn6Ao7.js","/assets/RawRows-n1GgkuqK.js","/assets/Reports-DVgJSBH4.js","/assets/RequestStateChip-DvRM_XHU.js","/assets/RichTextEditor-Be8_h-jm.js","/assets/SaveState-CUkLZDNL.js","/assets/SdPanelSettings-DAqmcP4P.js","/assets/SearchInput-BOMvcfPt.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-B60I5gVp.js","/assets/ShiftDaily-bz4Dm7AI.js","/assets/ShiftTimes-CK3Xnx3W.js","/assets/SkuDetails-C6AzOpfW.js","/assets/SkuHistory-DH9qvW_C.js","/assets/Skus-D-PXqpVb.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-DvHdnLIA.js","/assets/Staff-DBcHcvUH.js","/assets/StaffListAtCheck-2k3QVauW.js","/assets/StatusBadge-CKqBjt-S.js","/assets/StatusBandsModal-qTRt-oN1.js","/assets/TargetGoal-B2rdF1_b.js","/assets/Targets-ChsQB0AE.js","/assets/TaskerResults-uh_IuC9B.js","/assets/TaskerSettings-CH7qSRWm.js","/assets/Tasks-BW-aVlUU.js","/assets/TechAnalytics-CuPQPu_z.js","/assets/TechArchive-BQJr_sIF.js","/assets/TechCells-OqOqcKFm.js","/assets/TechEntry-5vLAiIll.js","/assets/TechJournal-DcYx3YL8.js","/assets/TechProblems-sB0vaE6U.js","/assets/TechReport-iHtgue_U.js","/assets/TechStandards-DuloqUBP.js","/assets/TgProfile-DMTc9K21.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-B-RVMFgc.js","/assets/TrelloAnalytics-CF5i62XL.js","/assets/TrelloSettings-CSxevJ-Y.js","/assets/TrendChart-P5YV6fZs.js","/assets/TripleSpeedometer-DYK_ncEq.js","/assets/Trudoyomkost-BWlSWMA4.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BJEBTLsD.js","/assets/UsersManagement-nEynXslL.js","/assets/VerifixPage-UOEUDjWd.js","/assets/VerifixParity-cQ__iVDC.js","/assets/VfxApiMap-CmRXambO.js","/assets/VfxDictionaries-DqZtHDcp.js","/assets/VfxEmployees-7meWSvSG.js","/assets/VfxHrMoves-SloFhWzB.js","/assets/VfxJobs-DaiPghin.js","/assets/VfxPhoto-DMNGj9jB.js","/assets/VfxShifts-CGsHw1dA.js","/assets/VfxState-qCMxNuHk.js","/assets/VfxTimebooks-cUxDhmau.js","/assets/VfxTimesheet-DPt2wtw5.js","/assets/WatchProgress-DQiBr2Of.js","/assets/WebLogin-D_yE7n0y.js","/assets/WeightsEditor-BAxPJYwL.js","/assets/WorkersAttendance-DnekxB23.js","/assets/WorkersComposition-CrNRoY4m.js","/assets/WorkersMovements-CWa4C-0V.js","/assets/WorkersPage-Dru0G9c2.js","/assets/Zagruzka-DGp3fg8D.js","/assets/ZagruzkaCell-hPNI7rMb.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-5BXHH2n-.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-tXksivpM.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-DYmLq_IK.js","/assets/broadcastTree-CuGdOFpu.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-BO0NXE8r.js","/assets/cellMoveRefusal-BLQ9wg-a.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-WNJ8Op-8.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-Bd-AcV0Y.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-DInKVEVU.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-ynRnWT0F.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-TyZMPdme.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CsYT5KVS.css","/assets/index-Z-iFYO06.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-CNx-JpGQ.js","/assets/kundalik-kaizen-MY11NREX.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BXZXeCkv.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-5IMYHjm6.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-CRrKiwaX.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-PcHXH80w.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-gOuqp_u9.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-VqNVl14p.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BbvcT3AG.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-jGMID3J1.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BxP6-I6J.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-Dsq8iZZG.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-Co5DEGli.js","/assets/useMutation-KtnCKjnn.js","/assets/useOpenParam-6mS9IYOE.js","/assets/useStatusBands-DNq2hLFq.js","/assets/useUrlScope-CThXD6SW.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-B-5mmEkC.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-DtMCbWFw.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-CVkFq_f5.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-DFE3Yhmh.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-ZoJ0Spji.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
