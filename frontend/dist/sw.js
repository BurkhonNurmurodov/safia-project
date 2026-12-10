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

const BUILD = "2026-12-10T11:21:03.623Z";
const PRECACHE = ["/","/assets/AdminPage-drJCw9hV.js","/assets/AdminTabs-BtF9cHvP.js","/assets/AiKeys-CMBFnuOH.js","/assets/AnalysisBoard-lvNhprPs.js","/assets/ApiAccess-CzhrFl3u.js","/assets/AppLauncher-CernN2PU.js","/assets/Arc-GHuPIAO_.js","/assets/Assessment-J-b5MNd0.js","/assets/AssessmentGrade-CDAxpNr9.js","/assets/AssessmentList-CQFPtAOf.js","/assets/Assistant-OXER1I1J.js","/assets/AttendanceCleanup-BiaUwsX5.js","/assets/AttendanceUpload-1wy6KGnR.js","/assets/AuditTable-DOKZ4gqj.js","/assets/Audits-3EMRSfi8.js","/assets/BolimsModal-3i0ED4A9.js","/assets/Brak-THGHzWIQ.js","/assets/BrigadirProfile-BZCsjYn5.js","/assets/BrigadirsKpi-BMtKTmE9.js","/assets/Broadcast-BMRS_Irr.js","/assets/BroadcastReceivers-DmXTr7Uc.js","/assets/BroadcastRecord-CtASqZMO.js","/assets/Button-BpDDtN8R.js","/assets/CatLockNotice-CnrIhTDb.js","/assets/CategoryLegendModal-Do3_Lw6d.js","/assets/CellConcerns-BBvlZy0p.js","/assets/CellDetails-BXc9buwf.js","/assets/CellFormModal-D35OkNj1.js","/assets/CellIdent-BNnuS4XD.js","/assets/CellLink-1VIHxpKR.js","/assets/Cells-C1lJdC-a.js","/assets/ColumnFilter-CBs9p7W6.js","/assets/ColumnsPicker-CSLDwGRJ.js","/assets/CommentsModal-DiN_vmDY.js","/assets/ComparisonTable-Oeoyi6pz.js","/assets/Concerns-ZDhVShd1.js","/assets/ConcernsPieces-XJWA41Iv.js","/assets/ContainerBolims-Dx4PI7hZ.js","/assets/ContainerFlow-CrKemD5k.js","/assets/ContainerTotalsCard-CEspI9nj.js","/assets/Containers-Bva8GpfA.js","/assets/CountStepper-JQd-epjs.js","/assets/Daily-CUdneUhX.js","/assets/DataSources-DMMWH4RG.js","/assets/DataTable-CbmJzGR5.js","/assets/DateRangePicker-CO_00yML.js","/assets/DayReportView-CWNyx6vK.js","/assets/DayStepper-Ar4imKjk.js","/assets/DayStrip-BXP6F5p0.js","/assets/DbBackup-Cfl1K9Vz.js","/assets/Defects-C4NPh7Cw.js","/assets/DemoWorld-DaAHfhKI.js","/assets/DifferenceBreakdown-DJ8HQsfK.js","/assets/DocAudit-Dh_ZcI6R.js","/assets/DoneNoteModal-cIEBX-qS.js","/assets/Downtime-L7urfagU.js","/assets/Education-DxUQlbRs.js","/assets/EducationGuide-ByABkovn.js","/assets/EducationLesson-B0Z-gc7i.js","/assets/EmptyState-CDbi1psy.js","/assets/Equipment-CVHKgzd-.js","/assets/EquipmentClean-B2PGFikP.js","/assets/Exam-BKRwBRX5.js","/assets/ExamAdmin-DX2JkfPp.js","/assets/Factories-BeL1XV7n.js","/assets/FactorySelect-DpuGqYp_.js","/assets/Gamification-d1AH3zEP.js","/assets/GroupBadge-B--CGIv0.js","/assets/HeatmapChart-TOiUM9kh.js","/assets/HourlyContainers-DeNOKCG1.js","/assets/HubSettings-DFglQ-bJ.js","/assets/HubTaskDetail-CrH7uCaw.js","/assets/HubTasks-BQipby6I.js","/assets/IdleCell-DvQ1xAKj.js","/assets/IdleOwners-mOP0OHn0.js","/assets/IdleSolutions-DHdtEt5x.js","/assets/KPICard-Bt6AaWfG.js","/assets/Kaizen-Dl6mR77C.js","/assets/Kelish-Dk9QPu7c.js","/assets/Kitchen-B-IpdzFE.js","/assets/KpiBits-7TiMMBko.js","/assets/KpiDeltaCard-UR1zflaT.js","/assets/LangContext-DNL0e7rg.js","/assets/LangTextInput-8dAnh3iA.js","/assets/Layout-BuPpFTUK.js","/assets/LeaderAppeal-B900GqYR.js","/assets/LeaderDailyTasks-DjgG8qDX.js","/assets/LeaderDayReport-B5kLBjXo.js","/assets/LeaderNotCounting-CJ336dUV.js","/assets/LeaderTasksAdmin-BnnWd4m8.js","/assets/LeaderUnitReport-BJlmPO7b.js","/assets/Leaderboard-BDmWiE-2.js","/assets/Leaders-BeMxC6e_.js","/assets/LeadersKpi-zRpuGHAc.js","/assets/Lightbox-BdKqaLfr.js","/assets/LiveOverview-B-GZ1a9i.js","/assets/Login-DhE2WKZR.js","/assets/Logs-CjDFmgH3.js","/assets/LostWorkers-4uyJroN6.js","/assets/Meter-CAmx3x7g.js","/assets/NotFound-DUj77r8X.js","/assets/Notifications-DEbppjq7.js","/assets/NotionTasks-PebXkmWw.js","/assets/NotionTrackerSettings-Djkzo0bI.js","/assets/Ontime-DoZoO0io.js","/assets/OrgChart-D4dmv4Y_.js","/assets/Ovens-BmGlM5Av.js","/assets/OvensSettings-BhTfUXNf.js","/assets/Overview-xldoe3NN.js","/assets/OwnerChip-C9iRE08u.js","/assets/Pagination-CMdUiMT3.js","/assets/People-D5y_kUJB.js","/assets/PerenaladkaFactTable-BUTN7L7R.js","/assets/Permissions-DclwKu-_.js","/assets/PersonCard-Bobrr1eO.js","/assets/PersonTile-CvYgF_ny.js","/assets/PlanFulfillment-DdOyJLZw.js","/assets/Production-DR4oHt__.js","/assets/ProductionUpload-BExe4V-F.js","/assets/Profile-dLZxNC38.js","/assets/ProfileAvatar-CRlqP-Vu.js","/assets/ProfilesManagement-DdfCxxE0.js","/assets/ProofCamera-KJIcMCf-.js","/assets/ProofPhoto-C6plQ3Ji.js","/assets/QtyCell-QtfQR0T7.js","/assets/Quality-COvO9yYi.js","/assets/RawRows-CS11AInr.js","/assets/Reports-COoKntW3.js","/assets/RequestStateChip-BkBFuIFt.js","/assets/RichTextEditor-CVcuAIQR.js","/assets/SaveState-BBYI5Ayl.js","/assets/SdPanelSettings-DcJ_gxK_.js","/assets/SearchInput-0WeajQmz.js","/assets/SeasonalityHeatmap-RxhY6x1j.js","/assets/SetupTimes-Q7gpmL_j.js","/assets/ShiftDaily-BlkHSi0K.js","/assets/ShiftTimes-Bt2hnGck.js","/assets/SkuDetails-DmxzasxO.js","/assets/SkuHistory-u2RgnUgz.js","/assets/Skus-FpVxNxoY.js","/assets/SortableList-ty-e7_9A.js","/assets/SpecialRoles-BsM1fwZg.js","/assets/Staff-CC0DukqW.js","/assets/StaffListAtCheck-C1CjFA6s.js","/assets/StatusBadge-B2pmghFd.js","/assets/StatusBandsModal-BRWiN5MQ.js","/assets/TargetGoal-UOwSmwUW.js","/assets/Targets-BJz7imy0.js","/assets/TaskerResults-DfAwDUIk.js","/assets/TaskerSettings-Dcc-YmVF.js","/assets/Tasks-BZ6a4tmI.js","/assets/TechAnalytics-Dunudif_.js","/assets/TechArchive-BH7OL4yr.js","/assets/TechCells-DLPglqgM.js","/assets/TechEntry-CGpeWGnF.js","/assets/TechJournal--ho0woGI.js","/assets/TechProblems-Bb-Gddo5.js","/assets/TechReport-KpHP5BYS.js","/assets/TechStandards-C7sU4kOG.js","/assets/TgProfile-s0xj8XsM.js","/assets/TimeWheelPicker--uaB_Ruv.js","/assets/Toast-D4CI0-_7.js","/assets/Tooltip-CM4VBwDo.js","/assets/TranslationsEditor-CerXi9pG.js","/assets/TrelloAnalytics-CADhZ6GU.js","/assets/TrelloSettings-DVH8VGn0.js","/assets/TrendChart-CzfUyowK.js","/assets/TripleSpeedometer-crhHZ6Vk.js","/assets/Trudoyomkost-oyPXqfTS.js","/assets/UploadDropzone-1CmxiyBR.js","/assets/UsersActivity-BP35y7i-.js","/assets/UsersManagement-DIkv3SW3.js","/assets/VerifixPage-BnsY4udU.js","/assets/VerifixParity-BCeNxaQB.js","/assets/VfxApiMap-B2Gnd8Qh.js","/assets/VfxDictionaries-CS2Y5BiP.js","/assets/VfxEmployees-DLYCk874.js","/assets/VfxHrMoves-B7yjsOnN.js","/assets/VfxJobs-Bk5KhIOP.js","/assets/VfxPhoto-DDR2EX1W.js","/assets/VfxShifts-B49lnURf.js","/assets/VfxState-dwxfja64.js","/assets/VfxTimebooks-B1e_IzPX.js","/assets/VfxTimesheet-DwzFLXa3.js","/assets/WatchProgress-D_xWrbnr.js","/assets/WebLogin-m99ZrwZ5.js","/assets/WorkersAttendance-HF6IZEd5.js","/assets/WorkersComposition-xPV_YIVD.js","/assets/WorkersMovements-BWAy42xv.js","/assets/WorkersPage-CoOHycaJ.js","/assets/Zagruzka-CXr4CHtE.js","/assets/ZagruzkaCell-2NT3aYZ3.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DL-vPqYT.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-DY8b1hCV.js","/assets/appealTask-BASOpqLm.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DvAYrbx4.js","/assets/badge-check-CFA5SOkd.js","/assets/bolim-TbqNYNfw.js","/assets/book-check-BLFKgQSS.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-BOVeg0lI.js","/assets/broadcastTree-0ddoNa9c.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-Cg34fCBQ.js","/assets/cellMoveRefusal-DLDdcuo2.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clapperboard-pNceyQIQ.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/compass-BOCU628N.js","/assets/concernCategories-rL1vALcD.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/createLucideIcon-CKAPfDOx.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/dialogLayers-B3CPuiel.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-B-h6GsGa.js","/assets/en-dark-DmM6xhs-.webp","/assets/en-dark-DsW94kev.webp","/assets/en-dark-Hd_T_Ufr.webp","/assets/en-dark-QaNkOeVs.webp","/assets/en-light-BR-OAdM1.webp","/assets/en-light-Bq1P0Itq.webp","/assets/en-light-Chr6NW6Q.webp","/assets/en-light-Cs5kbckd.webp","/assets/equipmentTryText-BOUPhwxf.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-DdmaV-VU.js","/assets/flowUtil-Hp7ALFIi.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-5oCN_6O7.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-DiigkTWw.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hubTasksShared-ZBOeso_R.js","/assets/idleTime-CHPnJRpw.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/inbox-DrJkJBRt.js","/assets/index-CQx9xR1B.js","/assets/index-CsYT5KVS.css","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-d6p4EPY_.js","/assets/kundalik-kaizen-SPKf3-GT.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-C3wkutFt.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-DGM-rHUr.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/marks-Cd38A4_i.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-KtvresbA.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-DItlUQB7.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/ovensUtil-Btvn9a3_.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-DFQvScr-.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-DqjjPaw5.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-CHP52T3M.js","/assets/play-DfhR5Wpr.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-a2ZamHEY.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-DWBteH_r.js","/assets/roundWindows-DP9knEes.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-FhNecTlT.js","/assets/ru-dark-B-5ZsFrf.webp","/assets/ru-dark-DrdWV83s.webp","/assets/ru-dark-fZdEvhfc.webp","/assets/ru-dark-xSZ4rbjd.webp","/assets/ru-light-Bl9OkqsA.webp","/assets/ru-light-CZ-PFH-8.webp","/assets/ru-light-Ct2Dm5Zw.webp","/assets/ru-light-DOR6qFLB.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CQIFFPA-.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-D3YJ2R-I.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-CKZsxKyJ.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s7-Bzh9fcVi.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DCVWA2jz.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CeBLc2fE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/shuffle-DEYFI45-.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-n327Jg5M.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-CxPVdLx1.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-B0c0ufvt.js","/assets/techShared-Dwz_oc7b.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-DS5OSHzv.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-DLvbiy7s.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-DC2zLMpZ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useLeaveGuard-saqJvwnU.js","/assets/useMutation-DlTcyhXn.js","/assets/useOpenParam-CT2WRByB.js","/assets/useStatusBands-CYo0T7zc.js","/assets/useUrlScope-nwViXjCa.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/uz-DXdzJPbV.js","/assets/uz-dark-BnStUeUI.webp","/assets/uz-dark-CQ2x836M.webp","/assets/uz-dark-ChbjUi7-.webp","/assets/uz-dark-Oi6HgJw-.webp","/assets/uz-light-Cjc6fXTy.webp","/assets/uz-light-DKLYa2If.webp","/assets/uz-light-DfyKJFwW.webp","/assets/uz-light-IFn-OoUl.webp","/assets/uz_cyrl-Dh6HtPD9.js","/assets/uz_cyrl-dark-9EPOAI9O.webp","/assets/uz_cyrl-dark-BHMXLEnl.webp","/assets/uz_cyrl-dark-Bibbq2Jv.webp","/assets/uz_cyrl-dark-Br2hycAG.webp","/assets/uz_cyrl-light-CL4W0TF3.webp","/assets/uz_cyrl-light-DLBCGcj1.webp","/assets/uz_cyrl-light-DvjSyilu.webp","/assets/uz_cyrl-light-xXLVHZvo.webp","/assets/vfx-Di3s6M4x.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BbT-VTPk.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/x-CfYkDDdF.js","/assets/yacheyka-tashkil-qilish-Cd1e-OuG.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
