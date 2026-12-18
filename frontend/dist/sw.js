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

const BUILD = "2026-12-18T07:35:45.578Z";
const PRECACHE = ["/","/assets/AdminPage-so5jL0gB.js","/assets/AdminTabs-Df3zLQ2D.js","/assets/AiKeys-CGOItWP_.js","/assets/AnalysisBoard-VSC-PW1N.js","/assets/ApiAccess-CubzpWoY.js","/assets/AppLauncher-CKmxdVBP.js","/assets/Arc-DcZsuUvp.js","/assets/Assessment-DICPXr0t.js","/assets/AssessmentGrade-C1sVkP4o.js","/assets/AssessmentList-TYw48dBH.js","/assets/Assistant-C3xlDnTt.js","/assets/AttendanceCleanup-LRe6VDNJ.js","/assets/AttendanceUpload-BzNSTTit.js","/assets/AuditPhotos-MIDafazD.js","/assets/AuditTable-Cy2EgYm_.js","/assets/Audits-FnSVY3D2.js","/assets/BackButton-CgGydioH.js","/assets/BoardHero-Ecmuy409.js","/assets/BolimsModal-EPLLAhQ2.js","/assets/Brak-BAmy9b9H.js","/assets/BrigadirProfile-R4N9x4d1.js","/assets/BrigadirsKpi-CSN6nEVK.js","/assets/Broadcast-sB6pZkjx.js","/assets/BroadcastReceivers-DG8KvSin.js","/assets/BroadcastRecord-BmBqEAgd.js","/assets/CatLockNotice-B-AB-cMz.js","/assets/CategoryLegendModal-OOOep5VG.js","/assets/CellConcerns-BDNSSneD.js","/assets/CellDetails-dvGhefgg.js","/assets/CellFormModal-kmFWLC9K.js","/assets/CellIdent-Cav7KQFf.js","/assets/CellLink-CRvGXNSv.js","/assets/Cells-Du6yZDJE.js","/assets/ColumnFilter-Br-9CnhW.js","/assets/ColumnsPicker-B_zQkZq-.js","/assets/CommentsModal-C5a88HjQ.js","/assets/ComparisonTable-CU5jrMS9.js","/assets/Concerns-DMo96XCt.js","/assets/ConcernsPieces-DVWILMEf.js","/assets/ConnectClaude-3jw1Yaxf.js","/assets/ContainerBolims-oji0XtlO.js","/assets/ContainerFlow-DhwCQRXN.js","/assets/ContainerTotalsCard-DsLNvFY1.js","/assets/Containers-BybrYBcL.js","/assets/CountStepper-C9IQOsfj.js","/assets/Daily-CPkwq2fx.js","/assets/DataSources-DlpTRgCC.js","/assets/DataTable-yPJNmNvT.js","/assets/DateRangePicker-Cfdb7cgv.js","/assets/DayReportView-CTcFkJ5d.js","/assets/DayStepper-DjcpMRMB.js","/assets/DayStrip-CxUj65oI.js","/assets/DbBackup-ClkTeKOM.js","/assets/Defects-CaGOCqva.js","/assets/DifferenceBreakdown-CGiFsPmR.js","/assets/DocAudit-DIgs2S54.js","/assets/DoneNoteModal-Tl9dBeEo.js","/assets/Downtime-Tdwx_0LE.js","/assets/Education--Tb53O0M.js","/assets/EducationGuide-BAXn_IDL.js","/assets/EducationLesson-CLX6CWpE.js","/assets/EmptyState-CZIpWiXV.js","/assets/Equipment-DMXVyOAR.js","/assets/EquipmentClean-BATIXkgW.js","/assets/Exam-xMQHfnOz.js","/assets/ExamAdmin-BFo6kL_9.js","/assets/Factories-0i3FAH5A.js","/assets/FactorySelect-v_b0u6MV.js","/assets/Gamification-_RJEg8-2.js","/assets/GroupBadge-D8USzm-Q.js","/assets/HeatmapChart-D6dP1kiT.js","/assets/HourlyContainers-BOBeBOJ_.js","/assets/HubSettings-CX2ckPop.js","/assets/HubTaskDetail-DIowYSik.js","/assets/HubTasks-x_egHL6t.js","/assets/IdleCell-BXoU_6hG.js","/assets/IdleOwners-KkmVwOrH.js","/assets/IdleSolutions-DaIOTxqq.js","/assets/KPICard-DK6nRe-a.js","/assets/Kaizen-BgUw_0eQ.js","/assets/Kelish-CqrsWu-l.js","/assets/Kitchen-DOh0GVTY.js","/assets/KpiBits-C0kKipGs.js","/assets/KpiDeltaCard-C9Nvt6bw.js","/assets/KruAudits-B6NzbuuL.js","/assets/LangContext-htfxqE5K.js","/assets/LangTextInput-BOR01aMK.js","/assets/Layout-QMRwuRkE.js","/assets/LeaderAppeal-BKRY0Wsy.js","/assets/LeaderDailyTasks-DQkzGlOS.js","/assets/LeaderDayReport-rOvmf8bh.js","/assets/LeaderNotCounting-reAKEIwa.js","/assets/LeaderTasksAdmin-BOTvyjZX.js","/assets/LeaderUnitReport-nZ9dKSSC.js","/assets/Leaderboard-DMZ9hyO8.js","/assets/Leaders-BB7MLhqp.js","/assets/LeadersKpi-B9K2hgEV.js","/assets/Lightbox-Ct2UO8Ir.js","/assets/LiveOverview-BFEdM9u0.js","/assets/Login-C01QmGOX.js","/assets/Logs-ChwPAfEF.js","/assets/LostWorkers-CD0FHdUB.js","/assets/Meter-DPbmknIL.js","/assets/NotFound-D-nydsar.js","/assets/Notifications-xhRqEayg.js","/assets/NotionTasks-QcFMtiGw.js","/assets/NotionTrackerSettings-DiSwizxB.js","/assets/Ontime-DQNiD4BS.js","/assets/OrgChart-CbrraCSm.js","/assets/Ovens-B2XfmeKe.js","/assets/OvensSettings-DMd1aaDT.js","/assets/Overview-CYOkBQo2.js","/assets/OwnerChip-CYB0kSk2.js","/assets/Pagination-BcNf7Gok.js","/assets/People-CfdkW1or.js","/assets/PerenaladkaFactTable-CsmtTjO_.js","/assets/Permissions-qXVFYjqH.js","/assets/PersonCard-m-8Pon6k.js","/assets/PersonTile-CkwNup8y.js","/assets/PlanFulfillment-Cf2Kmej3.js","/assets/Production-BYfzbweN.js","/assets/ProductionUpload-BKsyghi7.js","/assets/Profile-BRb92zyS.js","/assets/ProfileAvatar-BtMnOSeS.js","/assets/ProfilesManagement-BLht88kB.js","/assets/ProofCamera-gcLFKgVx.js","/assets/ProofPhoto-D6Eumivl.js","/assets/QtyCell-C9_e4vwk.js","/assets/Quality-DLXyQ0SU.js","/assets/RawRows-Ceu0FFmJ.js","/assets/Reports-DWfsJzlJ.js","/assets/RequestStateChip-B5Qz4QM_.js","/assets/RichTextEditor-B9SCqanW.js","/assets/RoundTimes-CdB4Hgqk.js","/assets/SaveState-D9812rSn.js","/assets/SdPanelSettings-BRrvJTRk.js","/assets/SearchInput-D7dJi231.js","/assets/SeasonalityHeatmap-CkedGRJ2.js","/assets/SetupTimes-CKJi0JPF.js","/assets/ShiftDaily-Xxu0wWut.js","/assets/ShiftTimes-C_D30Q1E.js","/assets/SkuDetails-CD4nPoSH.js","/assets/SkuHistory-DouFh9xX.js","/assets/Skus-CTbfc9Hu.js","/assets/SortableList-CRiDkVjQ.js","/assets/SpecialRoles-mHN7SFCy.js","/assets/Staff-qpur9Os1.js","/assets/StaffListAtCheck-CM0nccwD.js","/assets/StatusBadge-BK0d027p.js","/assets/StatusBandsModal-CY7JnzQ5.js","/assets/TargetGoal-DBzeGQJ9.js","/assets/Targets-DJu9nBNb.js","/assets/TaskerResults-D5qeSetp.js","/assets/TaskerSettings-BBmEEV80.js","/assets/Tasks-Cp0QuYrC.js","/assets/TechAnalytics-l5Hx2bwb.js","/assets/TechArchive-1S-DhzL8.js","/assets/TechCells-BjExjg0n.js","/assets/TechEntry-C-SFP-Mz.js","/assets/TechJournal-lZJo3Y1y.js","/assets/TechProblems-DrVKUvDe.js","/assets/TechReport-B_vPlToX.js","/assets/TechRooms-BmVd0TaI.js","/assets/TechStandards-BjgRzQ1A.js","/assets/TelegramClaude-Od-ty8vW.js","/assets/TestProfiles-DfcJcoO4.js","/assets/TgProfile-DYDXB17L.js","/assets/TimeWheelPicker-Bcp_Mn-w.js","/assets/Tooltip-D3qBgB0Z.js","/assets/TranslationsEditor-CaEJEzYJ.js","/assets/TrelloAnalytics-DljD4SwK.js","/assets/TrelloSettings-BzzSKh1x.js","/assets/TrendChart-Bfmu0IPX.js","/assets/TripleSpeedometer-BW7yEv1w.js","/assets/Trudoyomkost-CCOCOlSD.js","/assets/UploadDropzone-BuDRbGND.js","/assets/UsersActivity-DRFWWTby.js","/assets/UsersManagement-ZVwP0E45.js","/assets/VerifixPage-BMdBq92E.js","/assets/VerifixParity-_XsPqNgX.js","/assets/VfxApiMap-BB7zSs3B.js","/assets/VfxDictionaries-Nz7khIWh.js","/assets/VfxEmployees-CMXb-1c2.js","/assets/VfxHrMoves-BQ6qqeEp.js","/assets/VfxJobs-BgzH5nq-.js","/assets/VfxPhoto-BOwXMbEz.js","/assets/VfxShifts-XmwD3gFa.js","/assets/VfxState-DrRdCi7_.js","/assets/VfxTimebooks-CbU_bWyR.js","/assets/VfxTimesheet-qdMO1x9w.js","/assets/WatchProgress-DPmXqWWm.js","/assets/WebLogin-Dvue6f3p.js","/assets/WeightsEditor-DUS5xhLm.js","/assets/WorkersAttendance-CkX-iWO-.js","/assets/WorkersComposition-BtV1lGIm.js","/assets/WorkersMovements-BcRAkfUu.js","/assets/WorkersPage-C_r4u-J6.js","/assets/Zagruzka-BfJ4U0iS.js","/assets/ZagruzkaCell-D0U_3KB1.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DdJoYVCd.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-BvndDrfw.js","/assets/appealTask-D6xYkmHX.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-QDhYrmey.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bolim-TbqNYNfw.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-D8JRARsX.js","/assets/broadcastTree-Dka_Z-vT.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Bb7D475Z.js","/assets/cellMoveRefusal-B4oAztlq.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-Bfp2Y2EZ.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-C-6EVgmX.js","/assets/en-dark-AGFEOEmC.webp","/assets/en-dark-B-jv_0HM.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-BL55zDTf.webp","/assets/en-light-BWj5tUNy.webp","/assets/en-light-CkJdf4lE.webp","/assets/en-light-D07nL0zU.webp","/assets/en-light-GZw95GaE.webp","/assets/equipmentTryText-qECjNmNV.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-C74FOq-u.js","/assets/flowUtil-CC1gkJN-.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-59mFVOlK.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-ia8EC-O1.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-CZ_xxffU.js","/assets/hubTasksShared-DpJTz4qE.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-D230MvDd.css","/assets/index-Pz5Gsv6l.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-4cKpiILQ.js","/assets/kundalik-kaizen-C5sdbgmA.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-BUJhOzJJ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-DJO8YdVk.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-5Tn6z58F.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-BNUFsVjs.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-B64pXcuT.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-1vZR3Ilj.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-oNcU6TzK.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-CVLCcM-o.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-Bk-ENKVa.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-CScRSWKY.webp","/assets/ru-dark-CdtkEkJm.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-light-B1rPepqs.webp","/assets/ru-light-Bgz32u8j.webp","/assets/ru-light-Cv1JAUtd.webp","/assets/ru-light-DNnjUMo6.webp","/assets/ru-light-WHoOG3Wy.webp","/assets/ru-pa00LvPa.js","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-BcID_joc.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-BuKZB4J_.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-DgG4I26j.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-BiKoWmeZ.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-UmaeoaFr.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DiSnWbyX.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-BUyxG_O6.js","/assets/useMutation-wGidMH13.js","/assets/useOpenParam-B9aYWSsn.js","/assets/useStatusBands-cR7BNfYR.js","/assets/useUrlScope-vBmwBaRJ.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DrwumTP4.js","/assets/uz-dark-BEhUJQRU.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CpsqW_3L.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-light-1lW3ScFI.webp","/assets/uz-light-3QuuncSV.webp","/assets/uz-light-DRQD2KEH.webp","/assets/uz-light-DYI0GtlS.webp","/assets/uz-light-DrF2cAGS.webp","/assets/uz_cyrl-G_xoyKk8.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-CinUGclY.webp","/assets/uz_cyrl-dark-D02SXzok.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-CIae8lZu.webp","/assets/uz_cyrl-light-CL3fOFaa.webp","/assets/uz_cyrl-light-ClXnq2JC.webp","/assets/uz_cyrl-light-D9hAtIr1.webp","/assets/uz_cyrl-light-Dt--0tUX.webp","/assets/vfx-Bu29CI7G.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-eAsnTyL7.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-BxKBAwbD.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
