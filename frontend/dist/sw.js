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

const BUILD = "2026-12-25T05:57:36.548Z";
const PRECACHE = ["/","/assets/AdminPage-Cwf4YCQj.js","/assets/AdminTabs-GmQViII6.js","/assets/AiKeys-BQLeMf6X.js","/assets/AnalysisBoard-CgwNMoAv.js","/assets/ApiAccess-CyoxYQin.js","/assets/AppLauncher-DDJwEv6i.js","/assets/Arc-BIfzRXei.js","/assets/Assessment-DVsMxmHW.js","/assets/AssessmentGrade-DdbmLv4N.js","/assets/AssessmentList-2tpBx2yb.js","/assets/Assistant-CrnyGU11.js","/assets/AttendanceCleanup-CyH7Kkqv.js","/assets/AttendanceUpload-BKfvxm6o.js","/assets/AttestSettings-BOAJATNP.js","/assets/Attestation-B-S8Gyk9.js","/assets/AuditPhotos-Bzu-rcTj.js","/assets/AuditTable-CXpjVKMV.js","/assets/Audits-9B8kUE9I.js","/assets/BackButton-DUiDSPlM.js","/assets/BoardHero-pXYqGPfl.js","/assets/BolimsModal-CZ20SqXw.js","/assets/Brak-BdVEN5F9.js","/assets/BrigadirProfile-3JwKHFEd.js","/assets/BrigadirsKpi-9CILJT81.js","/assets/Broadcast-DAibRq29.js","/assets/BroadcastReceivers-CQN6sBRg.js","/assets/BroadcastRecord-Cx4Uo-XB.js","/assets/CatLockNotice-B3lP60wU.js","/assets/CategoryLegendModal-CMShGr_1.js","/assets/CellConcerns-C854b7G_.js","/assets/CellDetails-ZOL1VRkw.js","/assets/CellFormModal-XPNTHYlX.js","/assets/CellIdent-CxsN23To.js","/assets/CellLink-6bX22Z7e.js","/assets/Cells-BNdS7Znl.js","/assets/ColumnFilter-BsljfNId.js","/assets/ColumnsPicker-CwRxi0zv.js","/assets/CommentsModal-BXBwhBpy.js","/assets/ComparisonTable-BPmYiWqY.js","/assets/Concerns-Wy53Q7ew.js","/assets/ConcernsPieces-Dr2ayvUD.js","/assets/ConnectClaude-y6VZKwRR.js","/assets/ContainerBolims-BjmwJghJ.js","/assets/ContainerFlow-DtY3d51s.js","/assets/ContainerTotalsCard-Do-NNG_a.js","/assets/Containers-CgtiMI1r.js","/assets/CountStepper-DLUecOCx.js","/assets/Daily-CR5YSfo4.js","/assets/DataSources-BmME92Vb.js","/assets/DataTable-BVWSLH36.js","/assets/DateRangePicker-Bp3daCXj.js","/assets/DayReportView-8mJudTya.js","/assets/DayStepper-GUWHvaWy.js","/assets/DayStrip-D6pD5x5Y.js","/assets/DbBackup-CrhB-MJ2.js","/assets/Defects-DMb7WGTi.js","/assets/DifferenceBreakdown-Bj7kr9io.js","/assets/DocAudit-C5LKRBWs.js","/assets/DoneNoteModal-wLcM8LKh.js","/assets/Downtime-BaHIXUU_.js","/assets/Education-BVH0YW5I.js","/assets/EducationGuide-CFpgaqGA.js","/assets/EducationLesson-DfIj0t5b.js","/assets/EmptyState-DW-tmZRA.js","/assets/Equipment-B0yPLw3s.js","/assets/EquipmentClean-Je_gYPlC.js","/assets/Exam-Bj9DYIcK.js","/assets/ExamAdmin-Dx9LndWX.js","/assets/Factories-ax_Eu66d.js","/assets/FactorySelect-BXeflWqf.js","/assets/Gamification-CcGOA8by.js","/assets/GroupBadge-jn0yEsOt.js","/assets/HeatmapChart-CMY1B0Al.js","/assets/HourlyContainers-DzZKs44w.js","/assets/HubSettings-D-zSQFAb.js","/assets/HubTaskDetail-qwrT0kEk.js","/assets/HubTasks-N7jFk0iz.js","/assets/IdleCell-D8RLeqbS.js","/assets/IdleOwners-Bcuza5Tx.js","/assets/IdleSolutions-Ca29eczm.js","/assets/KPICard-CZvtMfZ4.js","/assets/Kaizen-DdXTN4wu.js","/assets/Kelish-D6D6npsF.js","/assets/Kitchen-y8iFJSjK.js","/assets/KpiBits-BPrDKJbM.js","/assets/KpiDeltaCard-CfphUst8.js","/assets/KruAudits-ZDbypCOM.js","/assets/LangContext-GKj8RhQq.js","/assets/LangTextInput-DshI2kFC.js","/assets/Layout-D7NzTmAk.js","/assets/LeaderAppeal-C_7SG7hV.js","/assets/LeaderDailyTasks-DgccnmJU.js","/assets/LeaderDayReport-D_UjlkEy.js","/assets/LeaderNotCounting-DG1z6FK6.js","/assets/LeaderTasksAdmin-9MM6dFT4.js","/assets/LeaderUnitReport-B4efWMsr.js","/assets/Leaderboard-VRaj1kzU.js","/assets/Leaders-CTSAE0j2.js","/assets/LeadersKpi-CvlFJfdW.js","/assets/LessonLabel-C2EK2S2_.js","/assets/Lightbox-wl-cGAwC.js","/assets/LiveOverview-Dk0-oQE1.js","/assets/Login-D0FmudzJ.js","/assets/Logs-BXZnh_TR.js","/assets/LostWorkers-CA8nempc.js","/assets/MailSettings-Crx6tfS6.js","/assets/Mailing-CzoaeyZG.js","/assets/MedCheck-btKcDR2a.js","/assets/MedToday-QvBkWwX2.js","/assets/MedTrend-DurBlTQI.js","/assets/Meter-Hq_71Pfy.js","/assets/NotFound-Ch3Vjyxe.js","/assets/Notifications-DRdZ22Ys.js","/assets/NotionTasks-DMVLYwyt.js","/assets/NotionTrackerSettings-BUAzM8Wn.js","/assets/Ontime-BfYYPUAi.js","/assets/OrgChart-Ce58DXl8.js","/assets/Ovens-LwXUknRQ.js","/assets/OvensSettings-Dcp028cX.js","/assets/Overview-Bd9kPNvp.js","/assets/OwnerChip-BJ--69AM.js","/assets/Pagination-CoqnzNUu.js","/assets/People-DsbSxgUN.js","/assets/PerenaladkaFactTable-CJvnxAUn.js","/assets/Permissions-zUzbs4nA.js","/assets/PersonCard-Ub61dci-.js","/assets/PersonTests-BwJ4j9UQ.js","/assets/PersonTile-DXsIJNmI.js","/assets/PlanFulfillment-CFbpS8DT.js","/assets/PlanRequest-DTdzlVRD.js","/assets/PlanRequests-DUOrLVlt.js","/assets/Production-DVo4qdaM.js","/assets/ProductionUpload-CRNIWX_z.js","/assets/Profile-DpufkgKQ.js","/assets/ProfileAvatar-CsB3YX7f.js","/assets/ProfilesManagement-CQdI-Gkz.js","/assets/ProofCamera-Cr4M1r-O.js","/assets/ProofPhoto-B2n7St3z.js","/assets/PublicEducation-PGAp1a4M.js","/assets/QtyCell-B2x63D9X.js","/assets/Quality-CjhkDnSf.js","/assets/RawRows-JYcBWWdz.js","/assets/Reports-Ddy9IAfq.js","/assets/RequestStateChip-CIgp5Uvw.js","/assets/RichTextEditor-DxQ6yAcT.js","/assets/RoundTimes-BSh4aN83.js","/assets/SaveState-Coax3Svb.js","/assets/SdPanelSettings-CtRItkzQ.js","/assets/SearchInput-DuUm3lnj.js","/assets/SeasonalityHeatmap-CY2QydlU.js","/assets/SetupTimes-Due6v8ek.js","/assets/ShiftDaily-DNkz5Egk.js","/assets/ShiftTimes-_eE-EHH4.js","/assets/SittingWhen-Bwvpk7Rd.js","/assets/SkuDetails-BSto1Ry1.js","/assets/SkuHistory-BzXK9kHd.js","/assets/Skus-DfbElZga.js","/assets/SortableList-B-E3BbwF.js","/assets/SpecialRoles-BOjDsxWm.js","/assets/Staff-DR1AF8HL.js","/assets/StaffListAtCheck-Du4UXst1.js","/assets/StatusBadge-DdHuqV_q.js","/assets/StatusBandsModal-BC8qpp0R.js","/assets/TargetGoal-DPQCrR_b.js","/assets/Targets-wHaCEyjt.js","/assets/TaskerResults-BklTq9sf.js","/assets/TaskerSettings-DSImF0Zc.js","/assets/Tasks-B_Apy_M8.js","/assets/TechAnalytics-BJnwtr4Y.js","/assets/TechArchive-Df5FK4D6.js","/assets/TechCells-BzU2dHOq.js","/assets/TechEntry-OVvs41yt.js","/assets/TechJournal-HX4yWQpK.js","/assets/TechProblems-Dsdqjeji.js","/assets/TechReport-Oy15ykSX.js","/assets/TechRooms-Cxw1-RqY.js","/assets/TechStandards-S1VyI7_0.js","/assets/TelegramClaude-jCxFMdEO.js","/assets/TestProfiles-B8LIDS4g.js","/assets/TgProfile-B4N4GU7-.js","/assets/TimeWheelPicker-CvYnXC5D.js","/assets/Tooltip-DU4f9Ebb.js","/assets/TranslationsEditor-W6dSDn30.js","/assets/TrelloAnalytics-Cjhp49Ro.js","/assets/TrelloSettings-DSz-QwHo.js","/assets/TrendChart-k_RBpu8T.js","/assets/TripleSpeedometer-CeVn2qIo.js","/assets/Trudoyomkost-B4bdhjIN.js","/assets/UploadDropzone-Dcs00fVV.js","/assets/UsersActivity-BYidKogj.js","/assets/UsersManagement-TzOE73Um.js","/assets/VerifixPage-Z-bqxbKj.js","/assets/VerifixParity-Dk2kCrUj.js","/assets/VfxApiMap-DKqh_3av.js","/assets/VfxDictionaries-8KZEqcYk.js","/assets/VfxEmployees-DJ50Swy9.js","/assets/VfxHrMoves-BQs2gXnT.js","/assets/VfxJobs-Da2dluB_.js","/assets/VfxPhoto-C7MSkyKR.js","/assets/VfxShifts-CKMnoC5x.js","/assets/VfxState-BWnlDad4.js","/assets/VfxTimebooks-DZTLjBQP.js","/assets/VfxTimesheet-DL-L0pir.js","/assets/WatchProgress-CZMJordR.js","/assets/WebLogin-ros3eIkj.js","/assets/WeightsEditor-7PLI-Q0I.js","/assets/WorkersAttendance-D0zTvfEU.js","/assets/WorkersComposition-X3bFS6cV.js","/assets/WorkersMovements-C7T3d-6q.js","/assets/WorkersPage-NpcApK4x.js","/assets/Zagruzka-B3zk5PkJ.js","/assets/ZagruzkaCell-D5hbXTk-.js","/assets/activity-dZ9yyl9J.js","/assets/adminNav-DMSR95pk.js","/assets/alarm-clock-MrbWxybR.js","/assets/api-CVElPfvJ.js","/assets/appealTask-D-pEaI-R.js","/assets/archive-DTdOSXSe.js","/assets/archive-restore-DXSK_Jud.js","/assets/arrow-down-Dm0xiC9-.js","/assets/arrow-down-right-zMMG6Pyd.js","/assets/arrow-down-up-tpf602od.js","/assets/arrow-down-wide-narrow-Bfso1j4S.js","/assets/arrow-left-right-D10GwtS3.js","/assets/arrow-right-left-BKOPzfOf.js","/assets/arrow-up-down-CrKzlpU4.js","/assets/arrow-up-narrow-wide-DkUWZ1tM.js","/assets/assessmentUtil-DQJr6XDa.js","/assets/attest-U3cnQwlo.jpg","/assets/attestationText-AT0VbCzn.js","/assets/badge-check-CFA5SOkd.js","/assets/barcode-BZZ8Fzf8.js","/assets/bot-DstKG01p.js","/assets/braces-DyYd14vP.js","/assets/briefcase-DjE1wCbD.js","/assets/brigadirFilters-Df6u22h_.js","/assets/broadcastTree-SpB5v25x.js","/assets/bug-CD9Y3LoZ.js","/assets/building-2-BIF82i8S.js","/assets/calendar-OeN9LYXM.js","/assets/calendar-clock-D0PCW1D1.js","/assets/calendar-days-DlDATtvk.js","/assets/calendar-x-2-B8eKYqQN.js","/assets/camera-C7zBg70B.js","/assets/cameraLens-BF1NAPJo.js","/assets/categories-DkI5ByMd.js","/assets/cellMoveRefusal-D9wXcLfm.js","/assets/cellName-BTmmfvZn.js","/assets/chartBase-CI53czkb.js","/assets/chartRange-BJnpFnEM.js","/assets/check-check-CjQyXeqq.js","/assets/chevron-left-CT-5js9_.js","/assets/chevrons-down-up-byaoonrp.js","/assets/chevrons-up-down-C9YQcvoN.js","/assets/circle-TngbJPzZ.js","/assets/circle-alert-BvTTHd4G.js","/assets/circle-check-big-DeNvCGWN.js","/assets/circle-dashed-CNrOwM94.js","/assets/circle-minus-Db1b-Uz8.js","/assets/circle-question-mark-B1mXPlSa.js","/assets/circle-slash-CCFVCj8V.js","/assets/circle-user-round-DOmC0Y2-.js","/assets/clipboard-check-ChrWfjgX.js","/assets/clipboard-list-FdutsdH5.js","/assets/clock-CcK6moD7.js","/assets/cloud-download-3lpixpPn.js","/assets/cloud-off-D0U03iCM.js","/assets/cloud-upload-DTfdxC8t.js","/assets/coins-BxAl11Xh.js","/assets/coins-CpuyTSRA.jpg","/assets/compass-BOCU628N.js","/assets/concernCategories-BjQg3k1g.js","/assets/concernsPhoneText-DVYGOYUW.js","/assets/cooking-pot-DQyud1zG.js","/assets/corner-down-right-DSXOdXzC.js","/assets/cpu-BxtkqH_j.js","/assets/crd-BLP85N9H.jpg","/assets/crd-D0p4OMcr.jpg","/assets/createLucideIcon-CKAPfDOx.js","/assets/crown-gUoKSNuG.js","/assets/database-Gp6a-9Z8.js","/assets/database-backup-Cb7AkpgT.js","/assets/door-open-CRohzbl6.js","/assets/download-BtnXpzPN.js","/assets/droplets-ixHSi35z.js","/assets/en-CY08XRvB.js","/assets/en-dark-B2hpw8TJ.webp","/assets/en-dark-CGhFEl5l.webp","/assets/en-dark-CSE2IVAu.webp","/assets/en-dark-Ci9uLvBN.webp","/assets/en-dark-DmfZuOEZ.webp","/assets/en-dark-eC4tVHq6.webp","/assets/en-light-2wmS9Wvj.webp","/assets/en-light-B2cHq7uF.webp","/assets/en-light-BAFincim.webp","/assets/en-light-BBO_cwH2.webp","/assets/en-light-DqCNwn4s.webp","/assets/en-light-jBD_Yfv3.webp","/assets/equipmentTryText-0cQ7GUhB.js","/assets/eraser-DP-edHPF.js","/assets/es-lCIXsQIe.js","/assets/external-link-BkAW5U14.js","/assets/eye--4SzZFUn.js","/assets/eye-off-DV54kYIK.js","/assets/factory-DPJzPosi.js","/assets/file-exclamation-point-BX5eGs-S.js","/assets/fingerprint-pattern-bsjvGfot.js","/assets/flag--Ag7Qo3y.js","/assets/flask-conical-CZKzlEWl.js","/assets/floorPhoneText-CyWwSiIp.js","/assets/flowUtil-DkWvZWO9.js","/assets/folder-tree-DGAyarbo.js","/assets/formatters-YGHSWdVb.js","/assets/formulas-CAKMFZ1j.js","/assets/funnel-DYimzUBX.js","/assets/gauge-C2x-Y0Tx.js","/assets/gift-DqrtfY_e.js","/assets/globe-DmFJWb77.js","/assets/graduation-cap-Cr1ytnCn.js","/assets/grid-3x3-BbhK2QBW.js","/assets/grip-vertical-DPns1GQo.js","/assets/guides-CBnIRBCA.js","/assets/haccp-sifat-va-oziq-ovqat-xavfsizligi-DxpMXQPo.js","/assets/hash-4lB25wZd.js","/assets/headset-JK7llXxG.js","/assets/hero-BE0Kp9B5.jpg","/assets/hero-D03xEhD0.jpg","/assets/hero-D0OaNjNW.jpg","/assets/hero-DY8wn63N.jpg","/assets/hero-DhgVCYvn.jpg","/assets/hourglass-Ba9IXFgh.js","/assets/hr-jamoa-va-kommunikatsiya-DLNd_rHE.js","/assets/hubTasksShared-C2mj9v87.js","/assets/idleTime-DMfIo0f6.js","/assets/image-QAOZNOSM.js","/assets/image-off-CRmCpG0e.js","/assets/image-plus-dm9rRHDF.js","/assets/image-up-B8hyKVnw.js","/assets/inbox-DrJkJBRt.js","/assets/index-D1YgKONr.css","/assets/index-MzIXe59l.js","/assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2","/assets/inter-cyrillic-wght-normal-DqGufNeO.woff2","/assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","/assets/inter-latin-wght-normal-Dx4kXJAl.woff2","/assets/key-round-BfVUrrVg.js","/assets/keyboard-CBs_lAAz.js","/assets/kpiUtil-BPYQ3gwK.js","/assets/kundalik-kaizen-Cr2LQl4v.js","/assets/layers-CtYlSEgK.js","/assets/layout-grid-CdOBgxwy.js","/assets/leaderBoard-DbWOO6dZ.js","/assets/link-2-off-CyXNcnuy.js","/assets/list-C81uAv6G.js","/assets/list-checks-CQAoBd5g.js","/assets/list-ordered-DkuqXwEr.js","/assets/list-tree-j9Vo1kB_.js","/assets/list-x-DgAOpzyb.js","/assets/liveHooks-COci7WVl.js","/assets/lock-open-Dj5ZOP33.js","/assets/log-in-DhKhI7rq.js","/assets/log-out-L78C-uFC.js","/assets/logo-CR_QmBu5.png","/assets/mail-CAeNFpDU.js","/assets/mailUtil-DUbWBgJc.js","/assets/marks-D9zb_iPE.js","/assets/medShared-CfWDi6N9.js","/assets/megaphone-DwTjJ7Tv.js","/assets/mehnat-muhofazasi-Kspk0E2g.js","/assets/message-square-text-6sgAty8a.js","/assets/minimize-2-BzvnhfIf.js","/assets/moon-D3FrNPHU.js","/assets/notionUtil-CFCtB1Hu.js","/assets/objectSpread2-CFc_O7Oo.js","/assets/openLink-BaVkRCRJ.js","/assets/ovensUtil-DNgG4Sd8.js","/assets/package-plus-Db8Pihr0.js","/assets/pages-CJ2WHxHL.js","/assets/pen-line-BmgsvtQP.js","/assets/pencil-DBy9thC7.js","/assets/peopleUtil-nx68mLt8.js","/assets/percent-osV9elmX.js","/assets/phone-ByDz8MPv.js","/assets/pin-CPNQ8pyJ.js","/assets/pin-off-DnpEjTiE.js","/assets/planUtil-BbikDHag.js","/assets/play-DfhR5Wpr.js","/assets/plug-QIsNExtO.js","/assets/plug-zap-Cg57Y2Gt.js","/assets/prop-types-Bmo_bfNJ.js","/assets/quote-DB58pNve.js","/assets/radio-Ds-2OTCt.js","/assets/react-apexcharts.esm-BpWmA7EY.js","/assets/refresh-ccw-dot-odHB0KG6.js","/assets/registers-B6r_dPhV.js","/assets/repeat-2-CFw7n1v-.js","/assets/repeat-DIs-1u7-.js","/assets/reportsUtil-B0RcYLH_.js","/assets/rows-3-DDfUpAdo.js","/assets/ru-Be1xIlcw.js","/assets/ru-dark-BJRoPsFB.webp","/assets/ru-dark-BZcrzF2L.webp","/assets/ru-dark-BozOj9aQ.webp","/assets/ru-dark-C32CVIr4.webp","/assets/ru-dark-Vz8xZmob.webp","/assets/ru-dark-dPKuzCyr.webp","/assets/ru-light-BNm5R_PX.webp","/assets/ru-light-BxBE2ANw.webp","/assets/ru-light-CMABM3aR.webp","/assets/ru-light-CSL8ZMGa.webp","/assets/ru-light-DRyYFNK0.webp","/assets/ru-light-ofY-ywYu.webp","/assets/s1-BkWyeFmj.jpg","/assets/s1-CFgzAOyH.jpg","/assets/s1-CKZsxKyJ.jpg","/assets/s1-nqg7hZuP.jpg","/assets/s1-xFjR2JfR.jpg","/assets/s2-CQIFFPA-.jpg","/assets/s2-DSBuGGlI.jpg","/assets/s2-D_Aa6jEC.jpg","/assets/s2-Dh4WN447.jpg","/assets/s2-eBv497oq.jpg","/assets/s3-6KP-2ziz.jpg","/assets/s3-B7AhCsgX.jpg","/assets/s3-CKOxVkr1.jpg","/assets/s3-Da2utntM.jpg","/assets/s3-DjiqT6O5.jpg","/assets/s4-8EDWGXTR.jpg","/assets/s4-CR6uDnIH.jpg","/assets/s4-Kt0PCtnO.jpg","/assets/s4-WvnT8CM6.jpg","/assets/s4-yjAyNzUO.jpg","/assets/s5-BaAXzJjr.jpg","/assets/s5-D3YJ2R-I.jpg","/assets/s5-ELfFxUeK.jpg","/assets/s5-d9C3P38t.jpg","/assets/s6-B4IBPWGI.jpg","/assets/s6-BSxE-5Zc.jpg","/assets/s6-BiFv7RqP.jpg","/assets/s6-DEVTuETg.jpg","/assets/s7-l4BLY5r9.jpg","/assets/save-XLNAa8G4.js","/assets/scan-barcode-Cj9HxIbD.js","/assets/scan-search-Cr4jEVnd.js","/assets/scopeLinks-DrPylP4G.js","/assets/scroll-text-byTf2F9g.js","/assets/search-x-DBqUROF-.js","/assets/segments-LrJdBA_E.js","/assets/send-horizontal-YjL3TGGd.js","/assets/settings-2-SK_W_cV9.js","/assets/shellPhoneText-B6LaK_Lp.js","/assets/shield-check-CabqO4zE.js","/assets/shield-off-CBQ_IX6g.js","/assets/shield-question-mark-Cex62EIS.js","/assets/shield-x-C6NV1z22.js","/assets/sifat-va-oziq-ovqat-xavfsizligi-UjGHOYjj.js","/assets/sigma-D8b54iYK.js","/assets/sliders-horizontal-CS_GXwEs.js","/assets/sparkles-4LXc_JfO.js","/assets/square-check-big-LVQ5gmui.js","/assets/square-kanban-CFJNetPA.js","/assets/srcdoc-BE-XvK48.js","/assets/star-ocCd1NkL.js","/assets/statusBands-TIiobS-X.js","/assets/sun-CGyPuIJT.js","/assets/sunrise-CvsU7Nra.js","/assets/table-2-SAsmjG-e.js","/assets/table-properties-BEpNC4S0.js","/assets/tag-CkXFfmTA.js","/assets/targets-CEu4KgG_.js","/assets/taskNo-x25pyJki.js","/assets/techShared-MWAdX-M_.js","/assets/timer-off-4MU7rfIQ.js","/assets/translations-B1A6ACd6.js","/assets/trash-2-Calf8rnO.js","/assets/trelloUtil-BBytckdo.js","/assets/trendBuckets-CcLM2xex.js","/assets/trending-down-CXKnY6tw.js","/assets/turnoverText-CyHrZ-Ll.js","/assets/turnoverUtil-D27AoZZ0.js","/assets/type-DXo6hrNb.js","/assets/undo-2-Dxj-l29O.js","/assets/unlink-XrJtPVEs.js","/assets/upload-SNYVUIqB.js","/assets/useChartTheme-CkU4x4eZ.js","/assets/useElementWidth-DWi1mFTx.js","/assets/useGuideAccess-BPpbLNFq.js","/assets/useInfiniteQuery-B0h6AunD.js","/assets/useLeaveGuard-DyNbKEpw.js","/assets/useLeaveRef-CPelmvRN.js","/assets/useMutation-BJ6QVsdQ.js","/assets/useOpenParam-CFv4l81U.js","/assets/usePaged-DmGEyb6Q.js","/assets/usePublicEducation-CpcANmzu.js","/assets/useStatusBands-0-_BWgmH.js","/assets/useUrlScope-DmIXF3D5.js","/assets/user-BcyBbTmt.js","/assets/user-check-DWdSNn8d.js","/assets/user-cog-CJ1B-kVv.js","/assets/user-minus-Bgqpc_fv.js","/assets/user-round-check-CDxTEZ7J.js","/assets/user-round-x-DdHdTBD1.js","/assets/user-x-JkLi5mf6.js","/assets/users-BLiihA4U.js","/assets/ustoz-DD5gplm3.jpg","/assets/uz-BAHn7Aek.js","/assets/uz-dark-0rET3vue.webp","/assets/uz-dark-C4mu6z9i.webp","/assets/uz-dark-CK16mfOS.webp","/assets/uz-dark-DRP8JsXW.webp","/assets/uz-dark-DfFcVRkU.webp","/assets/uz-dark-DoJLP-rQ.webp","/assets/uz-light-BQiDUyqW.webp","/assets/uz-light-B_vLc8AB.webp","/assets/uz-light-BxJCmty0.webp","/assets/uz-light-CEvZBif_.webp","/assets/uz-light-Ch3T3ENp.webp","/assets/uz-light-ZcooItzL.webp","/assets/uz_cyrl-DAng1ZW9.js","/assets/uz_cyrl-dark-6a5XWG0G.webp","/assets/uz_cyrl-dark-BRagt2FG.webp","/assets/uz_cyrl-dark-BzVznAhQ.webp","/assets/uz_cyrl-dark-CCFCjRJc.webp","/assets/uz_cyrl-dark-D6Sx6tfJ.webp","/assets/uz_cyrl-dark-Dn5ii8QF.webp","/assets/uz_cyrl-light-B1tyDBDU.webp","/assets/uz_cyrl-light-BGMJ-3qc.webp","/assets/uz_cyrl-light-Ci0G7R-_.webp","/assets/uz_cyrl-light-DAasX1Pv.webp","/assets/uz_cyrl-light-Dob-EeOZ.webp","/assets/uz_cyrl-light-Zdv7rp_d.webp","/assets/vfx-C0T2EDzD.js","/assets/video-MhtNKlXt.js","/assets/warehouse-DwU2uuLw.js","/assets/wcGroup-BdaXPVLF.js","/assets/wifi-Kb2ERZQ9.js","/assets/wrench-Y-wnMq0l.js","/assets/yacheyka-tashkil-qilish-C799F9l2.js","/icons/icon-192-maskable-v2.png","/icons/icon-192-v2.png","/icons/icon-512-maskable-v2.png","/icons/icon-512-v2.png","/manifest.webmanifest","/telegram-web-app.js","/favicon.ico","/favicon-32-v2.png","/favicon-192-v2.png","/apple-touch-icon-v2.png","/icons.svg","/logo.png","/logo-light-v2.png"];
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
