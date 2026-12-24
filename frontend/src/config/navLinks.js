// The sidebar's pages and sections — THE register and order (moved out of
// components/layout/Sidebar.jsx on 2026-10-31 so the header search,
// components/layout/GlobalSearch.jsx, can read it while the sidebar renders
// that search inside its phone drawer without an import loop). The comments on
// each section and link stay beside the sidebar code that reads them.
import {
  FileClock, History, Boxes, Activity, ArrowLeftRight, ArrowRightLeft, Award, BadgeCheck, BarChart2, BookMarked, BookOpenCheck, BotMessageSquare,
  Briefcase, BriefcaseBusiness, CalendarCheck, ChartSpline, ChefHat, CalendarClock, CalendarRange, ClipboardCheck, ClipboardList, ClipboardPen, Clock, Cog, Contact,
  Cpu, Crown, Factory, FileBarChart, Fingerprint, FlaskConical, Gauge, Gavel, Goal,
  GraduationCap, Grid3x3, IdCard, KeyRound, Lightbulb, LayoutDashboard, LayoutGrid, ListChecks, ListTodo, Medal, MessageSquarePlus,
  MessageSquareWarning, MonitorDot, Network, Package, ScanSearch, PackageCheck, PlaySquare, ScanFace, Settings, ShieldAlert, Sparkles, Stethoscope, Sun, Target,
  ScrollText, Send, Split, Mail, SquareKanban, PackageX, ReceiptText, ShieldCheck, ThermometerSnowflake, NotebookTabs, FileSpreadsheet, Archive, Siren, ChartColumn, Refrigerator, Snowflake, Microscope, TestTubes, MapPin, CookingPot, Timer, Trophy, Truck, UserCheck, Users, CalendarDays, TrendingUp, UsersRound, Waypoints, Wrench, PhoneCall, Hammer, SprayCan, createLucideIcon,
} from "lucide-react";
import { ADMIN_NAV, ADMIN_GROUPS, adminPage } from "./adminNav";
import { idleSolutionsRoles } from "./idleSolutions";

// ARC is the repair department: a wrench crossed with a screwdriver, drawn on
// lucide's grid and stroke (lucide has no screwdriver) so it sits with the
// other icons. The wrench is lucide's own; plain Wrench already marks
// «Perenaladka», so ARC gets the pair rather than a second lone wrench.
const Repair = createLucideIcon("repair", [
  ["path", { d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z", key: "wrench" }],
  ["path", { d: "M2.6 5.4a2 2 0 0 1 2.8-2.8l5 5-2.8 2.8z", key: "handle" }],
  ["path", { d: "m9 9 9.5 9.5", key: "shaft" }],
  ["path", { d: "m17.5 19.5 2-2", key: "tip" }],
]);

// `app` moves a link out of its group's app on the admin launcher («Ilovalar»,
// see APPS below); a link without one belongs to the app of its `group`.
export const ALL_LINKS = [
  { to: "/",         page: "overview", key: "nav.overview",       icon: LayoutDashboard, group: "top", app: "overview" },
  // «Yordamchi» — the AI assistant's full page (the panel opens from the header).
  { to: "/assistant", page: "assistant", key: "nav.assistant", icon: BotMessageSquare, group: "top" },
  { to: "/zagruzka", page: "zagruzka", key: "nav.zagruzka",        icon: BarChart2, group: "prod" },
  { to: "/leaderboard", page: "leaderboard", key: "nav.leaderboard", icon: Trophy, group: "lab" },
  // Admin-only gamification & rewards design preview («Safia Honors») — demo
  // data only. Page key `gamification` (admin-only by default, grantable).
  { to: "/gamification", page: "gamification", key: "nav.gamification", icon: Medal, group: "lab" },
  // «Maqsadlar» — goal board test screen: per-profile demo data, no page-access
  // key `targets` (admin-only by default, grantable).
  { to: "/targets", page: "targets", key: "nav.targets", icon: Goal, group: "lab" },
  // «Odam soni» — its three tabs are three pages since 2026-11-03 (the
  // operator), one row each in the order the tabs had. «Tarkib» is admins only
  // (its endpoint refuses everybody else), so it carries no page key.
  { to: "/workers/attendance",  page: "workers", key: "nav.workersAttendance",  icon: Users,          group: "people" },
  { to: "/workers/movements",   page: "workers", key: "nav.workersMovements",   icon: ArrowLeftRight, group: "people" },
  { to: "/workers/composition", page: "workers-composition", key: "nav.workersComposition", icon: Contact,        group: "people" },
  // «Hujjatlar tarixi» — the HR documents' odd histories (revived, stale,
  // flapped). In the admin app until 2026-11-16; admin-only, read-only.
  { to: "/doc-audit",           page: "doc-audit", key: "admin.tabDocAudit",    icon: FileClock,      group: "people" },
  { to: "/downtime", page: "downtime", key: "nav.idleTime",        icon: Clock, group: "prod" },
  // Which waiting cause hurts most, who answers for it, and what they wrote they will do.
  // admins, plus each role from its own first day (config/idleSolutions.js)
  { to: "/idle-solutions", adminOnly: true, roles: idleSolutionsRoles(), cap: "page.admin.idle-solutions", key: "nav.idleSolutions", icon: Lightbulb, group: "prod" },
  // «Ojidaniya kiritish» — the leaders' entry form for the same minutes the
  // /downtime page reads, so it sits beside it in Production, not in the lab.
  { to: "/idle-cell", page: "idle-cell", key: "nav.idleCell",   icon: Timer, group: "prod" },
  { to: "/staff",    page: "staff",    key: "nav.staff",           icon: Fingerprint, group: "people" },
  // «Ishdagilar soni» — how many people are at work in the factory right now,
  // read from Verifix (services/kitchen.py): counts only, for the kitchen that
  // cooks for them. Admin-only until opened on the Access tab. A People page:
  // on the launcher that is the HR app (2026-12-22, the operator — it was the
  // «Oshxona» app from 2026-11-12, and the search still finds it by that name).
  { to: "/kitchen", page: "kitchen", key: "nav.kitchen", find: "apps.kitchen", icon: ChefHat, group: "people" },
  { to: "/daily",    page: "daily",    key: "nav.daily",           icon: CalendarCheck, group: "prod" },
  { to: "/shift-daily", page: "shift-daily", key: "nav.shiftDaily", icon: ClipboardList, group: "prod" },
  { to: "/production", page: "production", key: "nav.production",    icon: Factory, group: "prod" },
  // «SKU tarixi» — the «Zagruzka fayli» catalog's SKUs over time (new,
  // removed, restored, re-coded). Admin-only until opened on the Access tab.
  { to: "/sku-history", page: "sku-history", key: "nav.skuHistory", icon: History, group: "prod" },
  // «SKUlar» — every SKU, the cell that makes it, its «Egasi» and brigadir.
  { to: "/skus", page: "skus", key: "nav.skus", icon: Boxes, group: "prod" },
  // «Konteynerlar» — the day's containers (totals · hour by hour · per
  // brigadir) laid out for a TV. Admin-only until opened on the Access tab.
  // On the launcher it is the first page of the «Konteynerlar» app (2026-11-14,
  // the operator: out of the Production app); page access unchanged. Without
  // the launcher it sits in the sidebar's own «Konteynerlar» section, not in
  // Production (2026-11-15, the operator: «it should be outside the production»).
  { to: "/containers", page: "containers", key: "nav.containers", icon: Package, group: "containers", app: "containers" },
  // «Konteynerlar oqimi» — AXO → Logistics → Leader, hour by hour
  // (docs/containers-flow.md). Three page keys, admin-only until granted:
  // `container-flow` is AXO (Fozilova Dilafruz), `container-logistics` is
  // Logistics (Nuriddin aka), `container-receive` a brigadir's «Qabul»,
  // `container-watch` the shift- and top-managers watching — any opens it.
  // Logistics has a row of its own since 2026-11-21 («Konteyner taqsimlash»,
  // below), so `container-logistics` no longer lists this one.
  { to: "/containers/flow", page: ["container-flow", "container-receive", "container-watch", "container-extra"], key: "nav.containerFlow", icon: PackageCheck, group: "containers", app: "containers" },
  // «Konteyner taqsimlash» — the logistics side of the same flow as a page of
  // its own (2026-11-21, the operator: «add another row for logistics to
  // splitting the containers … the thing related to the logistics bring to the
  // new row»): the requests waiting for a split, the split itself, and every
  // split read cell by cell with its workshop name. Page key
  // `container-logistics` (Nuriddin aka, Yusuf aka) and admins.
  { to: "/containers/split", page: "container-logistics", key: "nav.containerSplit", icon: Split, group: "containers", app: "containers" },
  { to: "/containers/bolims", page: "container-bolims", key: "nav.containerBolims", icon: MapPin, group: "containers", app: "containers" },
  // «Plan Bajarish» — out of the lab, beside the page whose ПЛАН/ФАКТ it reads.
  { to: "/plan",     page: "plan",     key: "nav.planFulfillment", icon: Target, group: "prod" },
  // «Plan Prognoz» — on the launcher the «Planning» app's page (2026-11-15,
  // the operator); for anybody else it stays in Production.
  { to: "/trudoyomkost", page: "trudoyomkost", key: "nav.trudoyomkost", icon: Gauge, group: "prod", app: "planning" },
  // «Reja o'zgarishlari» — the SAP plans changed, and the report per brigadir
  // (2026-12-23, the operator: a row of its own in the «Plan» app).
  // Admin-only; changed on «Zagruzka fayli».
  { to: "/plan-requests", page: "plan-requests", key: "nav.planRequests", icon: ClipboardPen, group: "prod", app: "planning" },
  // «O'z vaqtida yetkazish» — the on-time delivery report (the logistics
  // team's «on time report» sheet, read by the server). Admin-only by default.
  { to: "/ontime", page: "ontime", key: "nav.ontime", icon: Truck, group: "prod" },
  // Leader monitoring — ONE page for every role (the per-shift admin copies
  // are retired): the Smena filter inside it narrows to a shift, «All» shows
  // both. Shift 2's days come from the bot once the leader closed one there.
  { to: "/leaders", page: "leaders", key: "nav.leaders", icon: ClipboardCheck, group: "leaders" },
  { to: "/cells", page: "cells", key: "nav.cells", icon: LayoutGrid, group: "cells" },
  // On the launcher «Kaizen loyihalari», «Notion vazifalari» and «Vazifalar»
  // are the «Kaizen» app (2026-11-15, the operator); for anybody else each
  // stays in its own group.
  { to: "/kaizen", page: "kaizen", key: "nav.kaizen", icon: Sparkles, group: "quality", app: "kaizen" },
  // «Notion vazifalari» — the Notion "Production" task list, read-only
  // (services/notion_tracker.py); its reminders' settings are the admin tab.
  { to: "/notion-tasks", page: "notion-tasks", key: "nav.notionTasks", icon: ListChecks, group: "quality", app: "kaizen" },
  { to: "/quality", page: "quality", key: "nav.quality", icon: MessageSquareWarning, group: "quality" },
  { to: "/concerns", page: "concerns", key: "nav.concerns", icon: ShieldAlert, group: "quality" },
  // «Auditlar» — the KRU and technical audits read from panel.safiabakery.uz
  // (services/panel_audits.py). Page key `audits`: admins, and anybody granted it.
  { to: "/audits", page: "audits", key: "nav.audits", icon: ClipboardCheck, group: "quality" },
  // «KRU auditlari» — the KRU department's audits on a page of their own (2026-12-16,
  // pages/KruAudits.jsx, routers/kru_audits.py). Page key `kru-audits`: admins, and anybody granted it.
  { to: "/kru-audits", page: "kru-audits", key: "nav.kruAudits", icon: ScanSearch, group: "quality" },
  // «Nuqsonlar» — a cell's brak per SKU per day, the paper «Контрольный лист»
  // (pages/Defects.jsx). Page key `defects`: leaders, brigadirs, managers.
  { to: "/defects", page: "defects", key: "nav.defects", icon: PackageX, group: "quality" },
  // «Brak hisoboti» — the quality department's defect sheet («Отчет по браку»):
  // its analysis and its register (pages/Brak.jsx, routers/brak.py). Page key
  // `brak`: admin-only until the operator opens it.
  { to: "/brak", page: "brak", key: "nav.brak", icon: ReceiptText, group: "quality" },
  // «Hub vazifalari» — the tasks synced with the food-safety Hub (pages/HubTasks.jsx,
  // routers/hub_tasks.py, docs/hub-sync.md). Admin-only; admins grant it.
  { to: "/hub-tasks", page: "hub-tasks", key: "nav.hubTasks", icon: ShieldCheck, group: "quality" },
  // ARC service-ticket register — synced from the ARC API, admin-only by default.
  { to: "/arc", page: "arc", key: "nav.arc", icon: Repair, group: "quality", app: "arc" },
  // THE task board — both tiers (smena menejeri → brigadir, brigadir → lider)
  // on one page since 2026-09-04; the level is a column, not a second page.
  { to: "/tasks", page: "tasks", key: "nav.tasks", icon: ListTodo, group: "leaders", app: "kaizen" },
  { to: "/cell-concerns", page: "cell-concerns", key: "nav.cellConcerns", icon: MessageSquarePlus, group: "leaders" },
  { to: "/kelish", page: "kelish", key: "nav.kelish", icon: UserCheck, group: "leaders" },
  // «Tibbiy ko'rik» — when each worker must go for the medical check, read
  // off Verifix (2026-12-21, docs/med-check.md). Every production role, each
  // on their own reach. Three screens since the same day: «Bugun»,
  // «Xodimlar» (the register, pages/MedCheck.jsx), «Tahlil» — all on the page
  // key `med-check` («Klinika rejasi» went on 2026-12-21: «This page isn't
  // needed»). On the launcher a menu tab of the HR app (2026-12-22, the
  // operator: «Move Kitchen and Med check pages to HR app» — an app of its own
  // for a day); everybody else keeps the group. A leader's flat phone menu
  // names each with the group (`keyFor`). `find`: one more name the header
  // search finds a page by — «Bugun» alone says nothing of the medical check.
  { to: "/med-check/today", page: "med-check", key: "nav.medToday", keyFor: { leader: "nav.medTodayLeader" }, find: "nav.medCheck", icon: Sun, group: "medcheck" },
  { to: "/med-check", page: "med-check", key: "nav.medWorkers", keyFor: { leader: "nav.medWorkersLeader" }, find: "nav.medCheck", icon: Users, group: "medcheck" },
  { to: "/med-check/trend", page: "med-check", key: "nav.medTrend", keyFor: { leader: "nav.medTrendLeader" }, find: "nav.medCheck", icon: ChartSpline, group: "medcheck" },
  // «Tasker natijalari» — a Tasker department's КРУ score day by day over a
  // month (pages/TaskerResults.jsx, 2026-12-02). Admin-only until granted.
  { to: "/tasker-results", page: "tasker-results", key: "nav.taskerResults", icon: ChartSpline, group: "leaders" },
  // «Liderlar KPI» — the leaders' five KPIs on ONE page, as a leaderboard
  // (2026-10-19; it merged /worker-concerns, /turnover and /foreign-objects).
  // On the admin launcher it is a page of the «HR» app (2026-11-03, the
  // operator) beside «Brigadirlar KPI»; for anybody else it stays in Liderlar.
  // A leader opens their own results here and reads it as «Mening KPI»
  // (2026-11-30); `keyFor` names a link per role — read through `linkKey`.
  { to: "/leaders-kpi", page: "leaders-kpi", key: "nav.leadersKpi", keyFor: { leader: "nav.myKpi" }, icon: Award, group: "leaders", app: "hr" },
  // «Brigadirlar KPI» — HR's monthly brigadir KPI: turnover and the quality
  // register's corrective measures computed, mentoring / KRU / payout to come.
  { to: "/brigadirs-kpi", page: "brigadirs-kpi", key: "nav.brigadirsKpi", icon: BadgeCheck, group: "leaders", app: "hr" },
  // «Perenaladka» — on the launcher a page of the Production app (2026-11-15,
  // the operator: «Setup Times should be in Production instead of Overview»),
  // not of the Overview app its Cells group sits in.
  { to: "/setup-times", page: "setup", key: "nav.setupTimes", icon: Wrench, group: "cells", app: "prod" },
  { to: "/zagruzka-cell", page: "zagruzka-cell", key: "nav.zagruzkaCell", icon: FlaskConical, group: "lab" },
  // Live shift monitor — the wall screen (idle time + plan pace, right now).
  // Laboratory, admin-only until the operator opens it to shift managers.
  { to: "/live", page: "live", key: "nav.live", icon: MonitorDot, group: "lab" },
  // «Hisobotlar» — the platform's period report, every section folded out of
  // the page that owns it and downloadable as a document. Laboratory,
  // admin-only until the operator opens it on the Access tab. On the
  // launcher it is a page of the «Overview» app (2026-11-15, the operator:
  // «Reports should be in Overview» — it was an app of its own from
  // 2026-11-03); for anybody else it stays in the Laboratory group.
  { to: "/reports", page: "reports", key: "nav.reports", icon: FileBarChart, group: "lab", app: "overview" },
  // «Foydalanuvchilar faolligi» — on the launcher the last page of the
  // «Overview» app (2026-11-15, the operator: «Activity should be also in
  // Overview» — it was a one-page app of its own); the only row of the
  // headerless `system` group for everybody else, so its place here is free.
  { to: "/activity", page: "activity", key: "nav.activity", icon: Activity, group: "system", app: "overview" },
  // «Nomzodlarni baholash» — the five-department panel grading a Supervisor
  // candidate. Admin-only until the operator opens it to judges. On the
  // launcher a page of the «HR» app, after the two KPI pages (2026-11-20, the
  // operator: «move Assessment grading to HR app»); page access unchanged, and
  // for anybody else it stays in the Laboratory group.
  { to: "/assessment", page: "assessment", key: "nav.assessment", icon: Gavel, group: "lab", app: "hr" },
  // «Xodim kartasi» — everything the platform knows about ONE person of the
  // plant (/people/:employee_id). Laboratory, admin-only until opened.
  { to: "/people", page: "people", key: "nav.people", icon: Contact, group: "lab" },
  // «Trello tahlili» — a Trello board's analytics, read through Trello's API
  // (services/trello.py). ADMINS ONLY, and not grantable: no page key.
  { to: "/trello", page: "trello", key: "nav.trello", icon: SquareKanban, group: "lab" },
  // «Audit jadvali» — the public.audit table (written outside this codebase),
  // read-only (routers/audit_table.py). ADMINS ONLY, and not grantable.
  { to: "/audit", page: "audit", key: "nav.audit", icon: ScrollText, group: "lab" },
  // «Pechlar» — the Revent ovens: live board, bakes, utilisation, alarms and
  // door (services/revent_analytics.py). Admin-only until opened on the Access
  // tab. On the launcher it is the first page of the «Avtomatika» app
  // (2026-11-12, the operator), not a Laboratory page; its page access is
  // unchanged, and for anybody else it stays in the Laboratory group.
  // «Uskunalar» — the equipment register, edited by hand (routers/equipment.py).
  // Page key `equipment`: admins, and anybody granted it personally. A page of the «Avtomatizatsiya» app.
  { to: "/equipment", page: "equipment", key: "nav.equipment", icon: Hammer, group: "lab", app: "automation" },
  // «Uskunalar tozaligi» — each machine's three photos a day and the AI's word
  // on them (routers/equipment_clean.py). Page key `equipment-clean`: shift and
  // top managers, admins, and every person a machine names as «Mas'ul shaxs».
  { to: "/equipment-clean", page: "equipment-clean", key: "nav.equipmentClean", icon: SprayCan, group: "quality", app: "automation" },
  { to: "/ovens", page: "ovens", key: "nav.ovens", icon: CookingPot, group: "lab", app: "automation" },
  // «API» — a person's own tokens for the external read API and its manual
  // (routers/api_tokens.py). Admin-only until opened on the Access tab.
  { to: "/tokens", page: "api", key: "nav.api", icon: KeyRound, group: "lab" },
  // «Telegram → Claude» — a person's own Telegram account, used by Claude
  // through an MCP connector (pages/TelegramClaude.jsx, routers/tg_claude.py,
  // docs/telegram-claude.md). Admin-only at launch; admins grant it.
  { to: "/telegram-claude", page: "telegram-claude", key: "nav.telegramClaude", icon: Send, group: "lab" },
  // «Mailing» — each person's own @safiacorp.uz mailbox (2026-12-20,
  // pages/Mailing.jsx, routers/mailing.py, docs/mailing.md). Open to everyone
  // from the start; an app of its own on the launcher.
  { to: "/mailing", page: "mailing", key: "nav.mailing", icon: Mail, group: "mailing" },
  // «Verifix (test)» — what Verifix's API returns, one page per kind of data
  // (2026-10-03). Admin-only, no page keys: every page reads every employee
  // Verifix holds.
  { to: "/verifix/api", page: "verifix-test", key: "nav.vfx.api", icon: Network, group: "verifix" },
  { to: "/verifix/employees", page: "verifix-test", key: "nav.vfx.employees", icon: IdCard, group: "verifix" },
  { to: "/verifix/jobs", page: "verifix-test", key: "nav.vfx.jobs", icon: Briefcase, group: "verifix" },
  { to: "/verifix/timesheet", page: "verifix-test", key: "nav.vfx.timesheet", icon: CalendarRange, group: "verifix" },
  { to: "/verifix/hr", page: "verifix-test", key: "nav.vfx.hr", icon: ArrowRightLeft, group: "verifix" },
  { to: "/verifix/timebooks", page: "verifix-test", key: "nav.vfx.timebooks", icon: BookOpenCheck, group: "verifix" },
  { to: "/verifix/shifts", page: "verifix-test", key: "nav.vfx.shifts", icon: CalendarClock, group: "verifix" },
  { to: "/verifix/dictionaries", page: "verifix-test", key: "nav.vfx.dictionaries", icon: BookMarked, group: "verifix" },
  // «Texnologlar» — the cold rooms' temperature journal (2026-12-04, the ДКК
  // «Журнал температур» brought onto the platform; pages/technologists/*,
  // routers/technologists.py, docs/technologists.md). ONE page key
  // `technologists` for all seven screens, admin-only until opened; «Tahlil»
  // and the standards' changes are its manager's (`page.admin.technologists`).
  { to: "/technologists", page: "technologists", key: "nav.techEntry", icon: ThermometerSnowflake, group: "technologists" },
  { to: "/technologists/journal", page: "technologists", key: "nav.techJournal", icon: NotebookTabs, group: "technologists" },
  { to: "/technologists/report", page: "technologists", key: "nav.techReport", icon: FileSpreadsheet, group: "technologists" },
  { to: "/technologists/archive", page: "technologists", key: "nav.techArchive", icon: Archive, group: "technologists" },
  { to: "/technologists/problems", page: "technologists", key: "nav.techProblems", icon: Siren, group: "technologists" },
  { to: "/technologists/analytics", page: "technologists", key: "nav.techAnalytics", icon: ChartColumn, group: "technologists" },
  { to: "/technologists/standards", page: "technologists", key: "nav.techStandards", icon: Snowflake, group: "technologists" },
  // «Sovutish kameralari» (2026-12-16): the cooling rooms' register — each
  // room's number, place, cell, range and photo (pages/technologists/
  // TechRooms.jsx, routers/tech_rooms.py). Same page key.
  { to: "/technologists/rooms", page: "technologists", key: "nav.techRooms", icon: Refrigerator, group: "technologists" },
  // «Texnologlar biriktiruvi» (2026-12-04): which technologist answers for
  // which cell — the same page key, an eighth screen (pages/technologists/
  // TechCells.jsx, routers/tech_cells.py).
  { to: "/technologists/cells", page: "technologists", key: "nav.techCells", icon: Waypoints, group: "technologists" },
  // «Texnolog chaqirish» (2026-12-22): a cell leader calls a technologist —
  // sent to the Technologists module, which picks who comes (pages/TechCall.jsx,
  // routers/tech_call.py). Its own page key, leaders by default.
  { to: "/tech-call", page: "tech-call", key: "nav.techCall", icon: PhoneCall, group: "technologists" },
  // «Ta'lim» — video lessons published to profiles. First entry in its own
  // group: training is neither production data nor a register, and the group is
  // where the rest of it (courses, tests) will land.
  { to: "/education", page: "education", key: "nav.education", icon: PlaySquare, group: "education" },
  // «Imtihon» — the dashboard exam. Leaders sit it, supervisors read their unit.
  { to: "/exam", page: "exam", key: "nav.exam", icon: GraduationCap, group: "education" },
  // «Attestatsiya» — learn's attestation scores: who passed, who needs help,
  // who could step up (2026-12-19, pages/Attestation.jsx, docs/attestation.md).
  { to: "/attestation", page: "attestation", key: "nav.attestation", icon: Award, group: "education" },
];

export const NAV_GROUPS = [
  { id: "top" },                                   // Обзор — headerless
  { id: "prod",    labelKey: "navgrp.production", icon: Cog },
  // «Konteynerlar» — the containers' pages, apart from Production (2026-11-15,
  // the operator); the launcher's «Konteynerlar» app holds the same two.
  { id: "containers", labelKey: "apps.containers", icon: Package },
  { id: "people",  labelKey: "navgrp.people",     icon: UsersRound },
  { id: "leaders", labelKey: "navgrp.leaders",    icon: Crown },
  // «Tibbiy ko'rik» — the medical check's four screens (2026-12-21).
  { id: "medcheck", labelKey: "apps.medCheck",    icon: Stethoscope },
  { id: "quality", labelKey: "navgrp.quality",    icon: BadgeCheck },
  { id: "cells",   labelKey: "navgrp.cells",      icon: Grid3x3 },
  // «Ta'lim» — training. Its own section rather than a row in the Laboratory:
  // the lab is where pilots live, and lessons are not a pilot. First member of
  // a group built to take the rest of the training surfaces.
  { id: "education", labelKey: "navgrp.education", icon: GraduationCap },
  // «Texnologlar» — the cold rooms' temperature journal (2026-12-04).
  { id: "technologists", labelKey: "apps.technologists", icon: Microscope },
  // «Mailing» — the company mail inside the IMS (2026-12-20).
  { id: "mailing", labelKey: "apps.mailing", icon: Mail },
  // «Verifix (test)» — the attendance system's API, page by page (admin-only).
  { id: "verifix", labelKey: "navgrp.verifix",    icon: ScanFace },
  { id: "lab",     labelKey: "navgrp.lab",        icon: TestTubes },
  // The admin app's pages in the WHOLE register — what a capability grantee
  // sees of it (only the pages their grants open), and an admin with no app
  // open. Inside the admin app its own six sections take over (APPS.sections).
  { id: "admin",   labelKey: "nav.admin",         icon: Settings },
  { id: "system" },                                // Активность + catch-all — headerless
];

// «Ilovalar» — the app launcher (admins 2026-11-02, top-managers 2026-11-04;
// utils/launcherRoles.js). For them «/» is a grid of these tiles — a
// top-manager's only the apps holding a page they may open
// (hooks/useLauncher.js) — and while one is open the sidebar lists only its
// pages. An app is a nav group by default; ARC, the overview (with the reports,
// the activity page and the Cells group), HR (with the People, medical-check and
// Verifix groups), Kaizen and automation are apps of their own (a link's `app`,
// or its group's entry in `GROUP_APP`). An app taken out of this list goes into
// `RETIRED_APPS` (utils/navLayout.js) — a saved layout still names it.
// `hue` picks the tile's colour pair in index.css (`[data-app-hue]`).
// The assistant has no tile: the header's button already opens it everywhere.
export const APPS = [
  { id: "overview",  labelKey: "nav.overview",      icon: LayoutDashboard, hue: "gold" },
  { id: "prod",      labelKey: "navgrp.production", icon: Factory,         hue: "orange" },
  // «Planning» / «Plan» (2026-11-15, the operator): «Plan Prognoz» first,
  // out of Production («Plan Bajarish» stays there). Sky: free since the People tile went.
  { id: "planning",  labelKey: "apps.planning",     icon: CalendarDays,    hue: "sky" },
  // The people glyph, not the group's crown (2026-11-15, the operator) — the
  // People tile that wore it is gone; the grouped sidebar keeps the crown.
  { id: "leaders",   labelKey: "navgrp.leaders",    icon: UsersRound,      hue: "violet" },
  // HR — the People group's pages (2026-11-15, `GROUP_APP`; the kitchen's
  // «Ishdagilar soni» with them since 2026-12-22), the monthly KPIs, the
  // leaders' and the brigadirs' (2026-11-03), and «Nomzodlarni baholash»
  // (2026-11-20, out of the Laboratory).
  // `sections`: its own pages flush under the app's name (`top` — headerless,
  // no divider), then two folders, each holding the group of its id:
  // «Tibbiy ko'rik» (2026-12-22, the operator) and «Verifix (test)».
  { id: "hr",        labelKey: "apps.hr",           icon: BriefcaseBusiness, hue: "fuchsia",
    sections: [
      { id: "top" },
      { id: "medcheck", labelKey: "apps.medCheck", icon: Stethoscope },
      { id: "verifix", labelKey: "navgrp.verifix", icon: ScanFace },
    ] },
  { id: "quality",   labelKey: "navgrp.quality",    icon: BadgeCheck,      hue: "emerald" },
  // «Projects & Tasks» (2026-11-15, the operator — named «Kaizen» for an
  // hour that day; the id stays `kaizen`): «Kaizen loyihalari», «Notion
  // vazifalari» and «Vazifalar» — out of Quality and Liderlar. Blue: free
  // since «Hisobotlar» lost its tile, and no neighbour wears it.
  { id: "kaizen",    labelKey: "apps.kaizen",       icon: TrendingUp,      hue: "blue" },
  { id: "arc",       labelKey: "nav.arc",           icon: Repair,          hue: "rose" },
  { id: "education", labelKey: "navgrp.education",  icon: GraduationCap,   hue: "indigo" },
  { id: "lab",       labelKey: "navgrp.lab",        icon: TestTubes,       hue: "pink" },
  // The plant's machines read by the platform (2026-11-12, the operator) —
  // «Pechlar» first, out of the Laboratory. Its tile shows only to somebody
  // who may open one of its pages: admins, while `ovens` stays admin-only.
  // «Avtomatizatsiya» / «Автоматизация» (2026-11-15, the operator's call —
  // it was «Avtomatika» because the long word breaks mid-word on a 360px
  // phone's tile; do not shorten it back unasked).
  { id: "automation", labelKey: "apps.automation",  icon: Cpu,             hue: "amber" },
  // «Konteynerlar» (2026-11-14, the operator): the containers' own app — the
  // TV board out of Production, and the AXO → Logistics → Leader flow. Yellow:
  // the containers themselves are («сарик контенер»), and its look-alikes
  // (gold, amber) sit rows away from it.
  { id: "containers", labelKey: "apps.containers",  icon: Package,         hue: "yellow" },
  // «Texnologlar» / «Технологи» (2026-12-04, the operator: «Open a new app
  // called Technologists … visible only to admin for now») — the ДКК cold
  // rooms' temperature journal, seven screens. Teal: cold, and no neighbour
  // wears it. Shows only to whoever may open `technologists` (admins today).
  { id: "technologists", labelKey: "apps.technologists", icon: Microscope, hue: "teal" },
  // «Mailing» (2026-12-20, the operator: «a separate app on the menu called
  // mailing») — each person's own @safiacorp.uz mailbox. Cyan: free, and the
  // colour of a letter's envelope tab in the design.
  { id: "mailing",   labelKey: "apps.mailing",      icon: Mail,            hue: "cyan" },
  // Its pages come from config/adminNav.js; inside it the sidebar groups them
  // by `sections` (the six admin groups) instead of listing one flat column.
  { id: "admin",     labelKey: "nav.admin",         icon: Settings,        hue: "slate", sections: ADMIN_GROUPS },
];

// The admin app's pages as sidebar links, derived from ADMIN_NAV — never
// listed twice. `group` places them in the whole register, `section` inside
// the admin app; `tab` + `capKey` are what a capability grant is checked
// against (adminNav.adminAllows).
// An entry's `app` seats it in another app by default (its admin `section`
// would name a menu tab that app does not have).
export const ADMIN_PAGE_LINKS = ADMIN_NAV.map((n) => ({
  to: adminPage(n.id), key: n.labelKey, icon: n.Icon, app: n.app ?? "admin", group: "admin",
  section: n.app ? undefined : n.group, tab: n.id, capKey: n.capKey, danger: n.danger,
}));

// A whole nav group that sits inside another app on the launcher (2026-11-15,
// the operator: «Cells also should be in Overview. People app's screens
// should be in HR app») — a new page of such a group follows it by itself.
// The sidebar's grouped register (everybody without the launcher) is untouched.
// «Verifix (test)» joined HR the same day, «Tibbiy ko'rik» on 2026-12-22 —
// each there as a folder of its own (the HR app's `sections`).
const GROUP_APP = { cells: "overview", people: "hr", verifix: "hr", medcheck: "hr" };

export const appOf = (link) => link.app ?? GROUP_APP[link.group] ?? link.group;

// The i18n key a link is named by for this role — its `keyFor[role]`, else `key`.
export const linkKey = (link, role) => link?.keyFor?.[role] || link?.key;

// For a launcher role «/» is the launcher, so the overview answers at /overview.
export const adminPath = (to) => (to === "/" ? "/overview" : to);

// A LEADER's menu on a PHONE (below md — `hooks/useLeaderPhone.js`; the
// leader-phone redesign, 2026-11-20, the operator's decisions 2 and 4): five
// entries named for the JOB, in the order a shift asks for them, then the rest
// quieter. The names are `components/layout/shellPhoneText.js` `job.*` (code,
// four languages); the same names head the app bar. A leader has no launcher,
// so their menu was never the stored nav layout (`utils/navLayout.js` arranges
// the launcher roles' apps only): it is THIS list, and its order is code.
// - Two entries open «Lider nazorati» on a TAB: «Bugun» the checklist,
//   «Natijam» the monitor (the standing, the days, the way into the objections
//   and late proofs). `tab` is what the sidebar lights an entry by
//   (`components/layout/leaderPhoneNav.js`); the page's other tabs light neither.
// - An entry shows only when the leader may open its page (`page`).
// - `hue` is the job area's identity (utils/chartPalette.js CATEGORY_COLORS:
//   blue · orange · teal · purple · pink), worn on the menu icon only — never a
//   status colour; `light` is the 600 shade a white drawer needs for 3:1.
// - `LEADER_PHONE_QUIET` lead the quieter rows; everything else the leader may
//   open follows them in ALL_LINKS order. «Xavotirlar» (/concerns) leads them:
//   it READS like «Havotirlar» but is the one form that files a leader's own
//   concern TO THE BRIGADIR — hidden on 20 Nov (decision 2), leaders on phones
//   could no longer write to their supervisor (back 23 Nov).
export const LEADER_PHONE_JOBS = [
  { id: "bugun",      to: "/leaders",       tab: "checklist", page: "leaders",       icon: ClipboardCheck,    hue: "#3b82f6", light: "#2563eb" },
  { id: "havotirlar", to: "/cell-concerns",                   page: "cell-concerns", icon: MessageSquarePlus, hue: "#f97316", light: "#ea580c" },
  { id: "grafik",     to: "/kelish",                          page: "kelish",        icon: UserCheck,         hue: "#14b8a6", light: "#0d9488" },
  { id: "kutish",     to: "/idle-cell",                       page: "idle-cell",     icon: Timer,             hue: "#a855f7", light: "#9333ea" },
  { id: "natijam",    to: "/leaders",       tab: "monitor",   page: "leaders",       icon: Trophy,            hue: "#ec4899", light: "#db2777" },
  { id: "texnolog",   to: "/tech-call",                       page: "tech-call",     icon: PhoneCall,         hue: "#6366f1", light: "#4f46e5" },
];
export const LEADER_PHONE_QUIET = ["/leaders-kpi", "/concerns", "/tasks", "/education", "/exam"];
