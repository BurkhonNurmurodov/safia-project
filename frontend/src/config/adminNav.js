// The admin app's pages — THE list (order, grouping, icons, labels and
// capability filtering). Every admin page is a route of its own, /panel/<id>
// (pages/admin/AdminPage.jsx is the frame, pages/admin/adminPages.js the lazy
// page map); the sidebar, the header search, the launcher tile and the browser
// tab title all derive from this list. Never keep a second copy.
import {
  PhoneCall, ArrowLeftRight, Award, BellRing, Building2, CalendarDays, CircleSlash, ClipboardCheck, ClipboardList, Clock, Database, DatabaseBackup, FileUp, Fingerprint, FlaskConical, GraduationCap, IdCard, KeyRound, Languages, ListChecks, Mail, Megaphone, Network, ScanSearch, ScrollText, ShieldCheck, ShieldQuestion, Sparkles, SquareKanban, CookingPot, Crown, Plug, SlidersHorizontal, Trash2, UserX, Users, UsersRound, Wrench,
} from "lucide-react";

// The admin app's home; /panel/<id> is a page. The old single page,
// /admin/upload?tab=<id>, redirects here (App.jsx), so a link already sent in
// Telegram keeps working.
export const ADMIN_HOME = "/panel";
export const adminPage = (id) => `${ADMIN_HOME}/${id}`;

// May this viewer open this page? Admins open every page; anybody else only
// the pages their capability grants name (capability_tabs on the server).
// An admin's `capTabs` is every admin page less any switched off for them
// (the server's capability_tabs) — empty only while it loads, when nothing is hidden.
export const adminAllows = (n, isAdmin, capTabs = []) =>
  (isAdmin && !capTabs.length) || capTabs.includes(n.capKey ?? n.id);

// The first page a viewer may open, in register order — null when none.
export const firstAdminPage = (isAdmin, capTabs = []) => ADMIN_NAV.find((n) => adminAllows(n, isAdmin, capTabs)) ?? null;

// The six folders of the admin app's sidebar (2026-11-16; four until then —
// «Vositalar» held 19 of the 32 pages). `icon` heads each folder and is
// deliberately none of the page icons inside it. The ids are NEW on purpose:
// a layout saved on the org chart still names the old four, and
// utils/navLayout.js drops those (`RETIRED_TABS`), so their pages land here.
export const ADMIN_GROUPS = [
  { id: "adm-daily",   labelKey: "admin.group.daily",        icon: CalendarDays },
  { id: "adm-people",  labelKey: "admin.group.people",       icon: UsersRound },
  { id: "adm-leaders", labelKey: "admin.group.leaders",      icon: Crown },
  { id: "adm-plant",   labelKey: "admin.group.plant",        icon: SlidersHorizontal },
  { id: "adm-links",   labelKey: "admin.group.integrations", icon: Plug },
  { id: "adm-system",  labelKey: "admin.group.system",       icon: Wrench },
];

// Pages retired into another one (2026-11-16): the old address — a bookmark,
// a link in a Telegram message, a tab left open — lands on the page that does
// the job now. AdminPage.jsx reads this before ADMIN_NAV.
export const RETIRED_ADMIN = {
  access: "/panel/orgchart?v=apps",   // «Sahifalar (rol bo'yicha)» → the org chart's «Ilovalar» role ticks
  actions: "/panel/logs?via=grant",   // «Harakatlar tarixi» → «Jurnal», only what was done through a grant
  idlesource: "/panel/idleowners",    // «Kutish manbasi» — every unit reads its cells from 27 Aug 2026
  ltcutoff: "/panel/ltexclude?t=leaders",       // «Liderni hisobdan chiqarish» → a tab of «Hisobga olinmaydi»
  verifix: "/panel/verifixsync?t=connection",   // the Verifix connection → a tab of «Verifix»
  docaudit: "/doc-audit",             // «Hujjatlar tarixi» → a page of the HR app
};

export const ADMIN_NAV = [
  // Daily — what an admin opens every day, in the order the day runs.
  { id: "attendance",   group: "adm-daily",   Icon: ClipboardCheck, labelKey: "admin.tabAttendance",   descKey: "admin.desc.attendance" },
  // «SAP fayllari» sits in the Production app by default (2026-12-09, the
  // operator: «Move this page to the production app») — `app` names it; its
  // address, access and grants stay the admin app's.
  { id: "production",   group: "adm-daily",   Icon: FileUp,         labelKey: "admin.tabProduction",   descKey: "admin.desc.production", app: "prod" },
  { id: "broadcast",    group: "adm-daily",   Icon: Megaphone,      labelKey: "admin.tabBroadcast",    descKey: "admin.desc.broadcast" },

  // People & access — who is on the platform and what each may open.
  // «Tashkiliy tuzilma» — everybody on the platform as one chart: where they
  // stand, which pages they open, what was granted to them personally, and
  // the way to their «Xodim kartasi». Read-only, and first in its section: it
  // is the map of the registers under it. No capKey — it shows the whole
  // permission system. Grantable as `admin.tab.orgchart` (docs/permissions.md).
  // `wide`: a canvas, so AdminPage gives it the full content width.
  { id: "orgchart",     group: "adm-people",  Icon: Network,        labelKey: "admin.tabOrgChart",     descKey: "admin.desc.orgchart", wide: true },
  { id: "users",        group: "adm-people",  Icon: Users,          labelKey: "admin.tabUsers",        descKey: "admin.desc.users" },
  { id: "profiles",     group: "adm-people",  Icon: IdCard,         labelKey: "admin.tabProfiles",     descKey: "admin.desc.profiles" },
  { id: "permissions",  group: "adm-people",  Icon: KeyRound,       labelKey: "admin.tabPermissions",  descKey: "admin.desc.permissions" },

  // Leader control — the checklist: configure it, read what came back, say
  // what does not count, and the exam.
  { id: "ltasks",       group: "adm-leaders", Icon: ListChecks,     labelKey: "admin.tabLtasks",       descKey: "admin.desc.ltasks" },
  // What the leaders actually FILED, in both collection layers — the Google
  // Form rows and the bot days — with the proofs behind them, the per-task
  // reopen, and the choice of which submission counts on a day that holds
  // both. Sits directly under the matrix that CONFIGURES those tasks: one
  // configures the checklist, the other reads what came back. It can delete a
  // scored day and move a leader's score, so the one grant that admits it is
  // «Lider nazorati — admin» (`leaders.admin`, whose tab list names all four
  // leader destinations — the tab id IS the key, so no `capKey`).
  { id: "ltdaily",      group: "adm-leaders", Icon: ClipboardList,  labelKey: "admin.tabLtDaily",      descKey: "admin.desc.ltdaily" },
  // «Hisobga olinmaydi» — what does not count, as two tabs: leader-DAYS taken
  // out of the results (neither way, for the leader and their brigadir at
  // once) and LEADERS whose results stop from a date on. One page since
  // 2026-11-16: the two are read together and constantly mistaken for one
  // another. Admitted only by «Lider nazorati — admin», like "ltdaily" — it
  // moves a leader's score and a brigadir's.
  { id: "ltexclude",    group: "adm-leaders", Icon: CircleSlash,    labelKey: "admin.tabNotCounting",  descKey: "admin.desc.notcounting" },
  // «Imtihon» — the dashboard exam: assign it, read the results, edit the
  // bank. Grantable through `admin.exam.manage` (tab id = capability tab).
  { id: "exam",         group: "adm-leaders", Icon: GraduationCap,  labelKey: "admin.tabExam",         descKey: "admin.desc.exam" },

  // Plant setup — set once about the factory, then rarely touched.
  { id: "factories",    group: "adm-plant",   Icon: Building2,      labelKey: "admin.tabFactories",    descKey: "admin.desc.factories" },
  // The cells' working start/end register — per-shift defaults a cell inherits,
  // its own pair overriding them. A register only: nothing scores off it yet.
  { id: "shifttimes",   group: "adm-plant",   Icon: Clock,          labelKey: "admin.tabShiftTimes",   descKey: "admin.desc.shifttimes" },
  // WHO answers for each ojidaniya category — the name printed beside a cause
  // on every by-category surface, and the SCOPE of the «Kutish mas'uli» role.
  // No capKey: the assignment decides what a whole role may read, so handing
  // it out is handing out the ability to widen somebody's scope (the
  // `permissions` / `logs` model) — grantable as `admin.tab.idleowners` since 2026-11-19.
  { id: "idleowners",   group: "adm-plant",   Icon: ShieldQuestion, labelKey: "admin.tabIdleOwners",   descKey: "admin.desc.idleowners" },

  // Integrations — every outside system the platform talks to.
  // «Verifix» — two tabs since 2026-11-16: the SYNC (cells, leaders and
  // brigadirs FOLLOW Verifix through a stored Verifix id: mode and caps, the
  // queue of what it will not write by itself, hand ties, the pass log) and
  // the API CONNECTION (a dedicated read-only login, password sealed and never
  // shown back, and a connection test). No capKey: one moves people, cells and
  // access, the other reads every employee's attendance — grantable as
  // `admin.tab.verifixsync` (2026-11-19). The id stays `verifixsync` (the sidebar count, the bot's links).
  { id: "verifixsync",  group: "adm-links",   Icon: Fingerprint,    labelKey: "admin.tabVerifix",      descKey: "admin.desc.verifixall" },
  { id: "data",         group: "adm-links",   Icon: Database,       labelKey: "admin.tabData",         descKey: "admin.desc.data" },
  // «AI kalitlari» — EVERY AI API key, and which key + model each feature
  // runs on (the proof checker, the assistant's chat and voice, both weekly
  // reports). These are the platform's paid accounts —
  // grantable as `admin.tab.aikeys` since 2026-11-19. Keys are set nowhere else.
  { id: "aikeys",       group: "adm-links",   Icon: Sparkles,       labelKey: "admin.tabAiKeys",       descKey: "admin.desc.aikeys" },
  // The Tasker («Задачник (фабрика)») API: a sealed integration token and a
  // connection test (docs/tasker.md). No capKey — the token reads every
  // factory department's inspections (grantable: `admin.tab.tasker`).
  { id: "tasker",       group: "adm-links",   Icon: ScanSearch,     labelKey: "admin.tabTasker",       descKey: "admin.desc.tasker" },
  // The Hub task sync (docs/hub-sync.md): key A we issue, key B and the
  // Hub's address it issued, a connection test. No capKey — the keys open the
  // sync both ways (grantable: `admin.tab.hub`).
  { id: "hub",          group: "adm-links",   Icon: ArrowLeftRight, labelKey: "admin.tabHub",          descKey: "admin.desc.hub" },
  // panel.safiabakery.uz's «Минусы» (technical audit) read with a stored
  // login — the report has no API (docs/tasker.md). No capKey: the login is a
  // person's panel account (grantable: `admin.tab.sdpanel`).
  { id: "sdpanel",      group: "adm-links",   Icon: ShieldCheck,    labelKey: "admin.tabSdPanel",      descKey: "admin.desc.sdpanel" },
  // «Attestatsiya (learn)» — the key to learn.safiabakery.uz's factory
  // attestation scores and a connection test that shows what the API sends
  // (docs/attestation.md). No capKey: the key reads every konditer's, leader's
  // and brigadir's test results (grantable: `admin.tab.attest`).
  { id: "attest",       group: "adm-links",   Icon: Award,          labelKey: "admin.tabAttest",       descKey: "admin.desc.attest" },
  // «Kaizen ilovasi» — the key to safia-kaizen.uz's projects (docs/kaizen.md).
  // No capKey (grantable: `admin.tab.kaizen`).
  { id: "kaizen",       group: "adm-links",   Icon: Sparkles,       labelKey: "admin.tabKaizen",       descKey: "admin.desc.kaizen" },
  // «Pochta serveri» — where «Mailing» reaches mail.safiacorp.uz (IMAP/SMTP)
  // and which certificate it trusts (docs/mailing.md). No capKey: it decides
  // where every person's mail password is sent (grantable: `admin.tab.mail`).
  { id: "mail",         group: "adm-links",   Icon: Mail,           labelKey: "admin.tabMail",         descKey: "admin.desc.mail" },
  // «Texnologlar API» — the Technologists module's server, key and callback
  // secret that «Texnolog chaqirish» sends calls through (docs/technologists.md).
  // No capKey: the key opens calls in another system (grantable: `admin.tab.techcalls`).
  { id: "techcalls",    group: "adm-links",   Icon: PhoneCall,      labelKey: "admin.tabTechCalls",    descKey: "admin.desc.techcalls" },
  // «Trello» — the API key and the (sealed) token /trello reads boards with,
  // the boards it reads and what «done» means on each. No capKey: the token
  // reads every board its Trello member can open (grantable: `admin.tab.trello`).
  { id: "trello",       group: "adm-links",   Icon: SquareKanban,   labelKey: "admin.tabTrello",       descKey: "admin.desc.trello" },
  // «Notion eslatmalari» — the Notion task list's daily Telegram reminders
  // (moved from the GitHub bot, 2026-11-02): schedule, groups, team and the
  // bot's sealed token. Grantable: `admin.tab.notiontracker`.
  { id: "notiontracker", group: "adm-links",   Icon: BellRing,       labelKey: "admin.tabNotionTracker", descKey: "admin.desc.notiontracker" },
  // «Pechlar» — which Revent ovens the factory-LAN collector reads, at which
  // address. Grantable: `admin.tab.ovens`.
  { id: "ovens",        group: "adm-links",   Icon: CookingPot,     labelKey: "admin.tabOvens",        descKey: "admin.desc.ovens" },

  // System — the registers and audits, the interface texts, and LAST the two
  // tools that destroy data (red; never beside a daily one).
  // Every change on the platform, by category — one register nothing writes to
  // twice: read-only and append-only. Sits with the other accountability
  // surfaces. Grantable: `admin.tab.logs` (with its undo).
  { id: "logs",         group: "adm-system",  Icon: ScrollText,     labelKey: "admin.tabLogs",         descKey: "admin.desc.logs" },
  // READ-ONLY audit of workers an approved → supervisor exchange left on no
  // roster (an upload wiped the receiving unit's day and nothing put them back).
  // A report, not a repair: restoring a row moves that day's historical numbers.
  { id: "lostworkers",  group: "adm-system",  Icon: UserX,          labelKey: "admin.tabLostWorkers",  descKey: "admin.desc.lostworkers" },
  { id: "translations", group: "adm-system",  Icon: Languages,      labelKey: "admin.tabTranslations", descKey: "admin.desc.translations" },
  // «Test profillar» — the test brigadir and test leader for tutorial videos
  // (docs/test-profiles.md): ordinary profiles on a hidden plant, attached to
  // an existing account's profile switcher; their login, a generated
  // password, «rebuild now». Grantable: `admin.tab.test-profiles`.
  { id: "test-profiles", group: "adm-system", Icon: FlaskConical,   labelKey: "admin.tabTestProfiles", descKey: "admin.desc.testProfiles" },
  { id: "cleanup",      group: "adm-system",  Icon: Trash2,         labelKey: "admin.tabCleanup",      descKey: "admin.desc.cleanup", danger: true },
  { id: "dbdump",       group: "adm-system",  Icon: DatabaseBackup, labelKey: "admin.tabDbDump",       descKey: "admin.desc.dbdump",  danger: true },
];
