import { Suspense, useEffect, useState } from "react";
import { lazyWithReload } from "./utils/lazyPage";
import { ADMIN_PAGES } from "./pages/admin/adminPages";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { isNetworkError, isDown, subscribeConnectivity, OFFLINE_RETRY_MS } from "./utils/connectivity";
import { queryPersister } from "./utils/offlineCache";
import { FilterProvider } from "./context/FilterContext";
import { FactoryProvider } from "./context/FactoryContext";
import { ExamProvider } from "./context/ExamContext";
import { AssistantProvider } from "./context/AssistantContext";
import AssistantPanel from "./components/assistant/AssistantPanel";
import VoiceOrb from "./components/assistant/VoiceOrb";
import { ThemeProvider } from "./context/ThemeContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { GhostProvider } from "./context/GhostContext";
import { LangProvider, useLang } from "./context/LangContext";
// Pages are lazy-loaded so each ships as its own chunk and downloads only when
// first visited — this keeps the initial bundle small and speeds up loading.
// A branded <PageLoader/> is shown (via Suspense) while a page's chunk loads.
// A chunk that fails to load recovers through utils/importRecovery.js.

// /staff-live → /staff, carrying the query string (a bare <Navigate> drops it).
function StaffLiveRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/staff", search, hash }} replace />;
}

// «Odam soni»'s three tabs became three pages (2026-11-03): /workers — old
// bookmarks, links and remembered home routes — lands on the first, «Davomat»,
// carrying the query string.
function WorkersRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/workers/attendance", search, hash }} replace />;
}

// The three leaders' KPI pages were merged into «Liderlar KPI» (2026-10-19):
// each retired route lands on its own tab, the rest of the query kept.
function KpiTabRedirect({ tab }) {
  const { search, hash } = useLocation();
  const sp = new URLSearchParams(search);
  sp.set("tab", tab);
  return <Navigate to={{ pathname: "/leaders-kpi", search: `?${sp.toString()}`, hash }} replace />;
}

// lazyWithReload (utils/lazyPage.js): a page's own chunk, with .preload() —
// see preloadOpenedRoute below.
const Overview = lazyWithReload(() => import("./pages/Overview"));
// «Ilovalar» — an admin's and a top-manager's «/» (see HomeRoute).
const AppLauncher = lazyWithReload(() => import("./pages/AppLauncher"));
// The shift dashboard has a route of its own so an admin or a top-manager can
// open it; /daily still forks a shift-manager to the same component.
const ShiftDaily = lazyWithReload(() => import("./pages/ShiftDaily"));
const Zagruzka = lazyWithReload(() => import("./pages/Zagruzka"));
const Leaderboard = lazyWithReload(() => import("./pages/Leaderboard"));
const BrigadirProfile = lazyWithReload(() => import("./pages/BrigadirProfile"));
// «Odam soni» — three pages since 2026-11-03 (they were /workers' tabs).
const WorkersAttendance = lazyWithReload(() => import("./pages/workers/WorkersAttendance"));
const WorkersMovements = lazyWithReload(() => import("./pages/workers/WorkersMovements"));
const WorkersComposition = lazyWithReload(() => import("./pages/workers/WorkersComposition"));
const DocAudit = lazyWithReload(() => import("./pages/DocAudit"));
const PlanFulfillment = lazyWithReload(() => import("./pages/PlanFulfillment"));
const Ontime = lazyWithReload(() => import("./pages/Ontime"));
// «Hisobotlar» — the platform's period report (Laboratory, admin-only).
const Reports = lazyWithReload(() => import("./pages/Reports"));
const Ovens = lazyWithReload(() => import("./pages/Ovens"));
const Kitchen = lazyWithReload(() => import("./pages/Kitchen"));
const SkuHistory = lazyWithReload(() => import("./pages/SkuHistory"));
const PlanRequests = lazyWithReload(() => import("./pages/PlanRequests"));
const Skus = lazyWithReload(() => import("./pages/Skus"));
const SkuDetails = lazyWithReload(() => import("./pages/SkuDetails"));
const Containers = lazyWithReload(() => import("./pages/Containers"));
// «Konteynerlar oqimi» — AXO → Logistics → Leader (admins only while tried out).
const ContainerFlow = lazyWithReload(() => import("./pages/ContainerFlow"));
const ContainerBolims = lazyWithReload(() => import("./pages/ContainerBolims"));
const ApiAccess = lazyWithReload(() => import("./pages/ApiAccess"));
const Assessment = lazyWithReload(() => import("./pages/Assessment"));
const AssessmentGrade = lazyWithReload(() => import("./pages/AssessmentGrade"));
const People = lazyWithReload(() => import("./pages/People"));
const Downtime = lazyWithReload(() => import("./pages/Downtime"));
// The admin app: every page is /panel/<id> (pages/admin/AdminPage.jsx is the
// frame, pages/admin/adminPages.js the lazy page map), /panel its home.
const AdminPage = lazyWithReload(() => import("./pages/admin/AdminPage"));
const AdminHome = lazyWithReload(() => import("./pages/admin/AdminPage").then((m) => ({ default: m.AdminHome })));
const Staff = lazyWithReload(() => import("./pages/Staff"));
const Daily = lazyWithReload(() => import("./pages/Daily"));
const Production = lazyWithReload(() => import("./pages/Production"));
const Trudoyomkost = lazyWithReload(() => import("./pages/Trudoyomkost"));
const Leaders = lazyWithReload(() => import("./pages/Leaders"));
const LeaderDayReport = lazyWithReload(() => import("./pages/LeaderDayReport"));
const LeaderUnitReport = lazyWithReload(() => import("./pages/LeaderUnitReport"));
const LeaderAppeal = lazyWithReload(() => import("./pages/LeaderAppeal"));
const Cells = lazyWithReload(() => import("./pages/Cells"));
const CellDetails = lazyWithReload(() => import("./pages/CellDetails"));
const TgProfile = lazyWithReload(() => import("./pages/TgProfile"));
const Kaizen = lazyWithReload(() => import("./pages/Kaizen"));
const NotionTasks = lazyWithReload(() => import("./pages/NotionTasks"));
const IdleSolutions = lazyWithReload(() => import("./pages/IdleSolutions"));
const Quality = lazyWithReload(() => import("./pages/Quality"));
const LeadersKpi = lazyWithReload(() => import("./pages/LeadersKpi"));
const BrigadirsKpi = lazyWithReload(() => import("./pages/BrigadirsKpi"));
const Concerns = lazyWithReload(() => import("./pages/Concerns"));
const CellConcerns = lazyWithReload(() => import("./pages/CellConcerns"));
const Tasks = lazyWithReload(() => import("./pages/Tasks"));
const UsersActivity = lazyWithReload(() => import("./pages/UsersActivity"));
const SetupTimes = lazyWithReload(() => import("./pages/SetupTimes"));
const IdleCell = lazyWithReload(() => import("./pages/IdleCell"));
const ZagruzkaCell = lazyWithReload(() => import("./pages/ZagruzkaCell"));
const LiveOverview = lazyWithReload(() => import("./pages/LiveOverview"));
const Kelish = lazyWithReload(() => import("./pages/Kelish"));
const Arc = lazyWithReload(() => import("./pages/Arc"));
const Education = lazyWithReload(() => import("./pages/Education"));
const Exam = lazyWithReload(() => import("./pages/Exam"));
const EducationLesson = lazyWithReload(() => import("./pages/EducationLesson"));
const EducationGuide = lazyWithReload(() => import("./pages/EducationGuide"));
const PublicEducation = lazyWithReload(() => import("./pages/PublicEducation"));
const BroadcastReceivers = lazyWithReload(() => import("./pages/BroadcastReceivers"));
const BroadcastRecord = lazyWithReload(() => import("./pages/BroadcastRecord"));
const Gamification = lazyWithReload(() => import("./pages/Gamification"));
const Targets = lazyWithReload(() => import("./pages/Targets"));
const TargetGoal = lazyWithReload(() => import("./pages/TargetGoal"));
// «Trello tahlili» — a Trello board's analytics (Laboratory, admins only).
const TrelloAnalytics = lazyWithReload(() => import("./pages/TrelloAnalytics"));
// «Audit jadvali» — the public.audit table, read-only (Laboratory, admins only).
const AuditTable = lazyWithReload(() => import("./pages/AuditTable"));
const Equipment = lazyWithReload(() => import("./pages/Equipment"));
const EquipmentClean = lazyWithReload(() => import("./pages/EquipmentClean"));
const Defects = lazyWithReload(() => import("./pages/Defects"));
const Brak = lazyWithReload(() => import("./pages/Brak"));
const HubTasks = lazyWithReload(() => import("./pages/HubTasks"));
const TelegramClaude = lazyWithReload(() => import("./pages/TelegramClaude"));
const Mailing = lazyWithReload(() => import("./pages/Mailing"));
const ConnectClaude = lazyWithReload(() => import("./pages/ConnectClaude"));
const HubTaskDetail = lazyWithReload(() => import("./pages/HubTaskDetail"));
const TaskerResults = lazyWithReload(() => import("./pages/TaskerResults"));
// «Texnologlar» — the cold rooms' temperature journal, seven screens (2026-12-04).
const TechEntry = lazyWithReload(() => import("./pages/technologists/TechEntry"));
const TechJournal = lazyWithReload(() => import("./pages/technologists/TechJournal"));
const TechReport = lazyWithReload(() => import("./pages/technologists/TechReport"));
const TechArchive = lazyWithReload(() => import("./pages/technologists/TechArchive"));
const TechProblems = lazyWithReload(() => import("./pages/technologists/TechProblems"));
const TechAnalytics = lazyWithReload(() => import("./pages/technologists/TechAnalytics"));
const TechStandards = lazyWithReload(() => import("./pages/technologists/TechStandards"));
const TechCells = lazyWithReload(() => import("./pages/technologists/TechCells"));
const TechRooms = lazyWithReload(() => import("./pages/technologists/TechRooms"));
const TECH_PAGES = { "": TechEntry, journal: TechJournal, report: TechReport, archive: TechArchive,
  problems: TechProblems, analytics: TechAnalytics, standards: TechStandards, cells: TechCells, rooms: TechRooms };
// «Auditlar» — the KRU and technical audits read from panel.safiabakery.uz.
const Audits = lazyWithReload(() => import("./pages/Audits"));
// «KRU auditlari» — KRU's audits on a page of their own (2026-12-16).
const KruAudits = lazyWithReload(() => import("./pages/KruAudits"));
const Attestation = lazyWithReload(() => import("./pages/Attestation"));
const MedCheck = lazyWithReload(() => import("./pages/MedCheck"));
const TechCall = lazyWithReload(() => import("./pages/TechCall"));
// «Tibbiy ko'rik» as an app (2026-12-21): «Bugun», «Klinika rejasi», «Tahlil».
const MedToday = lazyWithReload(() => import("./pages/medcheck/MedToday"));
const MedTrend = lazyWithReload(() => import("./pages/medcheck/MedTrend"));
// «Verifix (test)» — the attendance system's API, page by page (admin-only).
const VfxApiMap = lazyWithReload(() => import("./pages/verifix/VfxApiMap"));
const VfxEmployees = lazyWithReload(() => import("./pages/verifix/VfxEmployees"));
const VfxJobs = lazyWithReload(() => import("./pages/verifix/VfxJobs"));
const VfxTimesheet = lazyWithReload(() => import("./pages/verifix/VfxTimesheet"));
const VfxHrMoves = lazyWithReload(() => import("./pages/verifix/VfxHrMoves"));
const VfxTimebooks = lazyWithReload(() => import("./pages/verifix/VfxTimebooks"));
const VfxShifts = lazyWithReload(() => import("./pages/verifix/VfxShifts"));
const VfxDictionaries = lazyWithReload(() => import("./pages/verifix/VfxDictionaries"));
const ProofCamera = lazyWithReload(() => import("./pages/ProofCamera"));
const Login = lazyWithReload(() => import("./pages/Login"));
const WebLogin = lazyWithReload(() => import("./pages/WebLogin"));
const Profile = lazyWithReload(() => import("./pages/Profile"));
const Notifications = lazyWithReload(() => import("./pages/Notifications"));
const Assistant = lazyWithReload(() => import("./pages/Assistant"));
const NotFound = lazyWithReload(() => import("./pages/NotFound"));

// The page being OPENED starts downloading at boot, in parallel with the
// sign-in (2026-10-23). A lazy page used to be fetched only once its route
// rendered — after the sign-in AND the access check had answered — so its code
// was one more network round trip in a row on every page load. Path → page,
// by the path's first segment (deeper paths named where they differ); a path
// not listed simply loads as before. Only a fetch: nothing renders, nothing is
// decided, and a page the viewer may not open costs its download and nothing
// else.
const ROUTE_PAGES = {
  "": Overview, zagruzka: Zagruzka, leaderboard: Leaderboard, brigadir: BrigadirProfile,
  workers: WorkersAttendance, plan: PlanFulfillment, ontime: Ontime, downtime: Downtime, "idle-solutions": IdleSolutions,
  reports: Reports, assessment: Assessment, people: People, trello: TrelloAnalytics, audit: AuditTable, audits: Audits, "kru-audits": KruAudits, attestation: Attestation, equipment: Equipment, "equipment-clean": EquipmentClean, defects: Defects, brak: Brak, "hub-tasks": HubTasks, "telegram-claude": TelegramClaude, mailing: Mailing, "tasker-results": TaskerResults, "med-check": MedCheck, "tech-call": TechCall, ovens: Ovens, kitchen: Kitchen, tokens: ApiAccess, "sku-history": SkuHistory, "plan-requests": PlanRequests, skus: Skus,
  staff: Staff, daily: Daily, "shift-daily": ShiftDaily, production: Production, containers: Containers,
  trudoyomkost: Trudoyomkost, cells: Cells, kaizen: Kaizen, "notion-tasks": NotionTasks, quality: Quality,
  concerns: Concerns, "cell-concerns": CellConcerns, "leaders-kpi": LeadersKpi, "brigadirs-kpi": BrigadirsKpi,
  tasks: Tasks, activity: UsersActivity, "setup-times": SetupTimes, "idle-cell": IdleCell,
  "zagruzka-cell": ZagruzkaCell, live: LiveOverview, kelish: Kelish, arc: Arc,
  education: Education, exam: Exam, targets: Targets, profile: Profile,
  notifications: Notifications, assistant: Assistant, proof: ProofCamera,
  "broadcast-receivers": BroadcastReceivers, broadcast: BroadcastRecord,
  overview: Overview,
};
// «/» is what the Telegram menu button opens, and a role without the overview
// is redirected from it to its first page (RequirePage) — remembered here, so
// the page that will actually open is the one fetched early. An admin's and a
// top-manager's «/» is the app launcher (HomeRoute), remembered the same way.
const HOME_ROUTE_KEY = "homeRoute";
const LAUNCHER_HOME_KEY = "homeLauncher";
function preloadOpenedRoute() {
  try {
    let path = window.location.pathname;
    if (path === "/" && localStorage.getItem(LAUNCHER_HOME_KEY)) {
      AppLauncher.preload();
      return;
    }
    if (path === "/") path = localStorage.getItem(HOME_ROUTE_KEY) || "/";
    const parts = path.split("/").filter(Boolean);
    const [first = "", second] = parts;
    let Page = ROUTE_PAGES[first];
    if (first === "leaders") {
      Page = second === "report" ? LeaderDayReport
        : second === "unit-report" ? LeaderUnitReport
        : second === "appeal" ? LeaderAppeal : Leaders;
    } else if (first === "workers") {
      Page = second === "movements" ? WorkersMovements
        : second === "composition" ? WorkersComposition : WorkersAttendance;
    } else if (first === "cells" && second) Page = CellDetails;
    else if (first === "tg-user") Page = TgProfile;
    else if (first === "technologists") Page = TECH_PAGES[second || ""];
    else if (first === "talim") Page = parts[2] === "guide" ? EducationGuide : PublicEducation;
    else if (first === "education" && second) Page = second === "guide" ? EducationGuide : EducationLesson;
    else if (first === "targets" && second) Page = TargetGoal;
    else if (first === "assessment" && second) Page = AssessmentGrade;
    else if (first === "panel") {
      AdminPage.preload();
      Page = second ? ADMIN_PAGES[second] : null;
    }
    Page?.preload?.();
  } catch { /* a hint only */ }
}
preloadOpenedRoute();
import PageLoader from "./components/ui/PageLoader";
import ErrorBoundary, { ScopedErrorBoundary } from "./components/ui/ErrorBoundary";
import ErrorScreen from "./components/ui/ErrorScreen";
import ConfirmDialog from "./components/ui/ConfirmDialog";
import {
  ArrowUpCircle, SmartphoneNfc, UserPlus, Clock, UserX, WifiOff, AlertTriangle, Lock, ChevronRight,
  UserRoundCog,
} from "lucide-react";
import FindInPage from "./components/FindInPage";
import OpenInAppPrompt from "./components/layout/OpenInAppPrompt";
import PasswordNotice from "./components/layout/PasswordNotice";
import DocumentTitle from "./components/DocumentTitle";
import { usePageAccess } from "./hooks/usePageAccess";
import { useCapabilities } from "./hooks/useCapabilities";
import { usesLauncher } from "./utils/launcherRoles";
import { canAccessPage, firstAccessibleRoute, ROLE_LABEL_KEYS, DEFAULT_PAGE_ACCESS } from "./config/pages";
import { idleSolutionsRoles } from "./config/idleSolutions";
import { useTranslit } from "./utils/transliterate";
import { inTelegram, getToken } from "./utils/session";
import api from "./utils/api";
import { APP_VERSION } from "./utils/version";
import useLeaderPhone from "./hooks/useLeaderPhone";
import { primeLeaderTab } from "./components/layout/leaderTab";
import { examAttemptId } from "./utils/examMode";

// A request that failed for want of a CONNECTION is tried again for as long
// as the connection is down (utils/connectivity.js) — every OFFLINE_RETRY_MS
// while the app knows it is offline, with the usual backoff otherwise — and
// never becomes an error: a page keeps showing what it has, and one that has
// nothing yet keeps its skeleton rather than printing an empty table as
// «nothing here». Any other failure keeps the one retry it always had.
// `networkMode: "always"` is what makes that the ONLY rule: react-query's own
// pause-while-offline follows `navigator.onLine`, which is true on a Wi-Fi
// with no internet behind it, and a PAUSED pending query reads as «loaded,
// empty» to every page. Mutations are "always" too — a change made offline
// fails and says so; it is never queued and fired later behind the person's
// back.
// `persister`: every answer is kept on the device and served back the first
// time a query mounts with nothing in memory (utils/offlineCache.js) — the
// pages open on their last data at once, offline too, and refresh behind it.
const backoff = (count) => Math.min(1000 * 2 ** count, 30_000);
const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: (count, err) => (isNetworkError(err) ? true : count < 1),
      retryDelay: (count, err) => (isNetworkError(err) && isDown() ? OFFLINE_RETRY_MS : backoff(count)),
      networkMode: "always",
      persister: queryPersister,
    },
    mutations: { networkMode: "always" },
  },
});

// Back online after a real gap: every page on screen re-reads at once (a
// query still sleeping between two retries is cancelled and sent now), so the
// data the band called «last loaded» is replaced within a second of the
// connection returning, not at each query's own next attempt.
let downSince = 0;
subscribeConnectivity((s) => {
  if (s.down) { downSince = s.since; return; }
  if (!downSince) return;
  const lasted = Date.now() - downSince;
  downSince = 0;
  if (lasted >= 3_000) qc.invalidateQueries({ refetchType: "active" }).catch(() => {});
});

function AuthGate({ children }) {
  const { auth, loading, botUsername, webLogin } = useAuth();
  const { t } = useLang();

  if (loading) {
    return <PageLoader where="auth" />;
  }

  // Opened in an ordinary browser with no live session — the password screen.
  // It renders in place of the app rather than at a /login route so that a
  // deep link (a bookmarked page, a bot deep-link followed on a laptop) is
  // still the URL in the address bar once the person signs in.
  if (auth?.status === "web_login") {
    return (
      <Suspense fallback={<PageLoader />}>
        <WebLogin onSuccess={webLogin} />
      </Suspense>
    );
  }

  // The «open as this profile» link was spent, expired (a minute), or the login
  // was disabled between the two presses. This tab was opened to BE somebody
  // else, so it says the link is dead rather than quietly signing the admin in
  // as themselves — the one outcome that looks like it worked and is not.
  if (auth?.status === "impersonate_failed") {
    return (
      <ErrorScreen
        tone="warning"
        icon={UserRoundCog}
        title={t("weblogin.impFailedTitle")}
        message={t("weblogin.impFailedMsg")}
        action={{ label: t("weblogin.impClose"), onClick: () => window.close() }}
        secondary={{ label: t("weblogin.impContinue"), href: "/" }}
      />
    );
  }

  if (auth?.status === "outdated_telegram") {
    const tgVersion = window.Telegram?.WebApp?.version;
    return (
      <ErrorScreen
        tone="warning"
        icon={ArrowUpCircle}
        title={t("auth.oldTgTitle")}
        message={t("auth.oldTgMsg")}
        action={{ label: t("auth.updateTg"), href: "https://telegram.org/dl" }}
        footnote={tgVersion ? `Telegram API v${tgVersion}` : null}
      />
    );
  }

  if (auth?.status === "no_init_data") {
    return (
      <ErrorScreen
        tone="warning"
        icon={SmartphoneNfc}
        title={t("auth.noInitTitle")}
        message={t("auth.noInitMsg")}
        action={botUsername ? { label: t("auth.openBot"), href: `https://t.me/${botUsername}` } : null}
        // The user agent is diagnostic, not an instruction. It used to sit in
        // the open at --text-4, where it read as part of the message and the
        // user was left parsing a Mozilla string; behind the disclosure it is
        // still one tap away for whoever is actually debugging the WebView.
        detail={navigator.userAgent}
        detailLabel={t("error.details")}
      />
    );
  }

  if (auth?.status === "not_registered") {
    const tg = window.Telegram?.WebApp;
    if (tg?.initData) {
      // Opened inside Telegram — sendData won't work from menu button, guide them to bot
      return (
        <ErrorScreen
          tone="brand"
          icon={UserPlus}
          live="status"
          title={t("auth.notRegisteredTitle")}
          message={t("auth.notRegisteredMsg")}
          action={
            botUsername
              ? {
                  label: t("auth.openBot"),
                  onClick: () => tg.openTelegramLink(`https://t.me/${botUsername}?start=register`),
                }
              : null
          }
        />
      );
    }
    return <Navigate to="/login" replace />;
  }

  if (auth?.status === "pending") {
    return (
      <ErrorScreen
        tone="warning"
        icon={Clock}
        live="status"
        title={t("auth.pendingTitle")}
        message={t("auth.pendingMsg")}
        // Approval happens in the bot, out of this tab's sight: without a way
        // to re-ask, the only way to learn it landed is to kill the app and
        // reopen it.
        action={{ label: t("auth.checkAgain"), onClick: () => window.location.reload() }}
      />
    );
  }

  if (auth?.status === "rejected") {
    return (
      <ErrorScreen
        tone="danger"
        icon={UserX}
        title={t("auth.rejectedTitle")}
        message={t("auth.rejectedMsg")}
      />
    );
  }

  // The catch-all also covers status "error" — the /api/auth request never
  // came back. That is overwhelmingly a dead connection rather than a broken
  // account, so it gets its own screen and, above all, a retry: the previous
  // shared "⚠️ something is wrong" card offered no control at all and left a
  // supervisor on a weak signal with nothing to tap.
  if (auth?.status !== "approved") {
    const offline = auth?.status === "error";
    return (
      <ErrorScreen
        tone={offline ? "warning" : "danger"}
        icon={offline ? WifiOff : AlertTriangle}
        title={offline ? t("auth.offlineTitle") : t("error.title")}
        message={offline ? t("auth.offlineMsg") : t("auth.errorMsg")}
        action={{ label: t("error.reload"), onClick: () => window.location.reload() }}
      />
    );
  }

  return children;
}

/** Admin plus the named roles (a read-only page the server also narrows). */
function RequireRoles({ roles, cap, children }) {
  const { auth } = useAuth();
  const { can, isLoading } = useCapabilities();
  if (roles.includes(auth?.role)) return children;
  // `cap` — a personal grant that opens the page past its roles.
  if (cap && isLoading) return <PageLoader where="caps" />;
  if (cap && can(cap)) return children;
  return <Navigate to="/" replace />;
}

/**
 * Gates the ADMIN view of the profile page (/profile/:ptype/:pid) — the same
 * audience as the Profiles tab it navigates from: admins, plus grantees of the
 * `admin.profiles.manage` capability (its panel tab id is "profiles"). The
 * backend enforces every write regardless; this only spares a denied visitor a
 * page of buttons that would all 403.
 */
/** An admin-panel page's audience outside /panel: admins and the grantees of
 *  the capability that opens tab `tab` (capability_tabs on the server). */
function RequireTab({ tab, children }) {
  const { auth } = useAuth();
  const { capTabs, isLoading } = useCapabilities();
  if (auth?.role === "admin" && (isLoading || !capTabs.length)) return children;
  if (isLoading) return <PageLoader where="caps" />;
  if (capTabs.includes(tab)) return children;
  return <Navigate to="/" replace />;
}

function RequireProfilesManage({ children }) {
  const { auth } = useAuth();
  const { capTabs, isLoading } = useCapabilities();
  if (auth?.role === "admin" && (isLoading || !capTabs.length)) return children;
  if (isLoading) return <PageLoader where="caps" />;
  if (capTabs.includes("profiles")) return children;
  return <Navigate to="/profile" replace />;
}

/**
 * /panel/<id> — one admin page. Keyed by the page, so moving between two admin
 * pages mounts a fresh Layout like any other navigation. Access is decided per
 * page inside AdminPage (admins: every page; a grantee: the pages their
 * capabilities name), so "run the Users tab" never becomes "run the panel".
 */
function PanelRoute() {
  const { id } = useParams();
  return <AdminPage key={id} id={id} />;
}

/**
 * The old single admin page, /admin/upload?tab=<id> — Telegram buttons and
 * messages already sent hold it for as long as the chat exists. It lands on
 * /panel/<id> with every OTHER query parameter kept (the bot's registration
 * button carries status=pending); with no tab, on the app's home. Permanent.
 */
function LegacyAdminRedirect() {
  const { search, hash } = useLocation();
  const sp = new URLSearchParams(search);
  const tab = (sp.get("tab") || "").replace(/[^a-z0-9-]/gi, "");
  sp.delete("tab");
  const rest = sp.toString();
  return <Navigate to={{ pathname: tab ? `/panel/${tab}` : "/panel", search: rest ? `?${rest}` : "", hash }} replace />;
}

/**
 * Shown when the active role has no accessible pages. This screen renders
 * OUTSIDE the Layout (no sidebar/role-switcher), so it must offer its own
 * escape hatches — otherwise a multi-role user (e.g. an admin who switched
 * into a page-less role) would be permanently trapped here.
 */
// Once per page load: re-checking empties a query that held nothing, the route
// shows its loader, and this screen mounts again — it must not report or ask twice.
let noAccessChecked = false;

function NoAccess({ page, dest }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const { auth, switchRole, leaveRole, logout, webSession } = useAuth();
  const { access } = usePageAccess();
  const { capPages, deniedPages } = useCapabilities();
  // Approved leaders and brigadirs — roles that HAVE pages — reached this screen
  // seconds after signing in (2026-11-20), and no record says why. Each showing
  // reports what the screen was decided on, once, through the crash door — in
  // the DM itself (`component`), since the log is not readable from outside.
  // Then it asks the server again: a screen decided on stale data opens the
  // page by itself once the fresh answer lands; a real «no pages» stays.
  const qc = useQueryClient();
  useEffect(() => {
    if (noAccessChecked) return;
    noAccessChecked = true;
    try {
      const role = auth?.role;
      // Bucketed, so one cause stays one fingerprint (one DM an hour).
      const age = (key) => {
        const at = qc.getQueryState(key)?.dataUpdatedAt;
        if (!at) return "none";
        const s = (Date.now() - at) / 1000;
        return s < 60 ? "fresh" : s < 3600 ? "minutes" : "older";
      };
      const diag = JSON.stringify({
        role, page, dest: dest || null, page_roles: access?.[page] ?? null,
        exam: Boolean(examAttemptId()),
        matrix: access === DEFAULT_PAGE_ACCESS ? "defaults" : "server",
        role_pages: Object.values(access || {}).filter((v) => Array.isArray(v) && v.includes(role)).length,
        access_age: age(["page-access"]), caps_age: age(["my-capabilities"]),
        cap_pages: capPages || [], denied: deniedPages || [],
        roles: (auth?.roles || []).length, token: Boolean(getToken()), web: webSession,
      });
      api.post("/api/crash-report", {
        message: `No-pages screen shown (${role || "no role"})`,
        stack: diag.slice(0, 3000),
        component: `NoAccess ${diag}`.slice(0, 2000),
        url: String(window.location.pathname + window.location.search).slice(0, 500),
        version: APP_VERSION,
        ua: String(navigator.userAgent || "").slice(0, 500),
      }).catch(() => {});
    } catch { /* a report must never break the screen */ }
    qc.invalidateQueries({ queryKey: ["page-access"] });
    qc.invalidateQueries({ queryKey: ["my-capabilities"] });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // In Telegram «Chiqish» is an UNREGISTER, so it asks first and leaves only the
  // active role — exactly the header's. Unconfirmed, this button deleted whole
  // accounts of people who pressed it to get past the screen (2026-11-20).
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaveError, setLeaveError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const others = (auth?.roles ?? []).filter(
    (r) => r.id !== auth?.active_role_ref && r.status === "approved",
  );
  // An account that holds an admin profile can fix this itself (Access tab) —
  // "contact an administrator" would read like a pending confirmation.
  const isAdminAccount = (auth?.roles ?? []).some((r) => r.role === "admin");
  return (
    <>
    <ErrorScreen
      tone="neutral"
      icon={Lock}
      code="403"
      live="status"
      title={t("access.noPagesTitle")}
      message={t(isAdminAccount ? "access.noPagesAdmin" : "access.noPages")}
      action={{ label: t("error.reload"), onClick: () => window.location.reload() }}
      secondary={{ label: t("nav.signOut"), onClick: webSession ? logout : () => setConfirmLeave(true) }}
    >
      {others.length > 0 && (
        <div className="space-y-2 text-left">
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-4)" }}>
            {t("access.switchProfile")}
          </p>
          {others.map((r) => {
            const rTkey = ROLE_LABEL_KEYS[r.role];
            const rRole = rTkey ? t(rTkey) : (r.role ?? "");
            return (
              <button
                key={r.id}
                onClick={() => switchRole(r.id)}
                // Hover used to be painted by onMouseEnter/onMouseLeave, which
                // never fire on a touchscreen — on the phone this app mostly
                // runs on, the row sat inert. The affordance is now the chevron
                // and the border, present at rest on every input.
                className="w-full flex items-center gap-2 text-left px-4 py-2.5 rounded-xl text-sm font-medium transition-colors hover:border-[var(--brand)]"
                style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
              >
                <span className="flex-1 min-w-0 truncate">
                  {tl(r.full_name) || rRole}
                  <span className="ml-2 text-xs" style={{ color: "var(--text-3)" }}>· {rRole}</span>
                </span>
                <ChevronRight size={15} style={{ color: "var(--text-4)" }} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </ErrorScreen>
      {confirmLeave && (
        <ConfirmDialog
          tone="danger"
          title={t("nav.signOutConfirmTitle")}
          message={t("nav.signOutConfirmText")}
          confirmLabel={t("nav.signOutConfirm")}
          cancelLabel={t("nav.signOutCancel")}
          error={leaveError}
          loading={leaving}
          onCancel={() => { setConfirmLeave(false); setLeaveError(null); }}
          onConfirm={() => {
            setLeaving(true);
            leaveRole(auth?.active_role_ref).catch((e) => {
              setLeaving(false);
              setLeaveError(e?.response?.data?.detail || t("common.requestFailed"));
            });
          }}
        />
      )}
    </>
  );
}

/**
 * Gates a route by the admin-configured page-access matrix. Admin always
 * passes. A denied user is redirected to their first accessible page, or shown
 * a "no pages" notice if they have none (avoids redirect loops).
 */
function RequirePage({ page, children }) {
  const { auth } = useAuth();
  // The ROUTER's location, never window.location: <Navigate> moves the address
  // bar at once and the routes a moment later, and a re-render of the OLD route
  // in that gap compared its own target with the new address — «already there,
  // still refused» — and showed «no pages» to leaders redirected from «/» to
  // /production (2026-11-21, the NoAccess report: page overview, dest /production).
  const { pathname } = useLocation();
  const { access, isLoading } = usePageAccess();
  const { capPages, deniedPages, isLoading: capsLoading } = useCapabilities();
  if (isLoading || capsLoading) return <PageLoader where="access" />;
  if (canAccessPage(auth?.role, page, access, capPages, deniedPages)) {
    if (page === "overview" && pathname === "/") {
      try { localStorage.removeItem(HOME_ROUTE_KEY); } catch { /* a hint only */ }
    }
    return children;
  }
  // The redirect target has to respect the denies too, or a person blocked from
  // their role's first page is bounced straight back into it and loops.
  const dest = firstAccessibleRoute(auth?.role, access, capPages, deniedPages);
  if (!dest || dest === pathname) return <NoAccess page={page} dest={dest} />;
  if (pathname === "/") {
    try { localStorage.setItem(HOME_ROUTE_KEY, dest); } catch { /* a hint only */ }
  }
  return <Navigate to={dest} replace />;
}

/**
 * «/» — for an admin (2026-11-02), a top-manager (2026-11-04), a shift-manager
 * and a brigadir (2026-12-23) the app launcher («Ilovalar»), the overview moving to /overview; for every other
 * role the overview, exactly as before. Which one it was is remembered for
 * preloadOpenedRoute.
 */
function HomeRoute() {
  const { auth } = useAuth();
  const launcher = usesLauncher(auth?.role);
  const leaderPhone = useLeaderPhone();
  useEffect(() => {
    try {
      if (launcher) localStorage.setItem(LAUNCHER_HOME_KEY, "1");
      else localStorage.removeItem(LAUNCHER_HOME_KEY);
    } catch { /* a hint only */ }
  }, [launcher]);
  if (launcher) return <AppLauncher />;
  if (leaderPhone) return <LeaderPhoneHome />;
  return <RequirePage page="overview"><Overview /></RequirePage>;
}

/**
 * A LEADER's «/» on a PHONE (2026-11-20, the operator's decision 1 of the
 * leader-phone redesign): «Bugun» — «Lider nazorati» on its checklist tab, the
 * day they owe — instead of the first page their access lists (it was «Zagruzka
 * fayli», the brigadir's file). Every door lands here: the Android app and the
 * PWA open «/», Telegram's menu button opens «/». A leader who may not open
 * `leaders` keeps the old way (RequirePage's first page); a leader's desktop
 * and every other role never reach this.
 */
function LeaderPhoneHome() {
  const { auth } = useAuth();
  const { access, isLoading } = usePageAccess();
  const { capPages, deniedPages, isLoading: capsLoading } = useCapabilities();
  if (isLoading || capsLoading) return <PageLoader where="access" />;
  if (!canAccessPage(auth?.role, "leaders", access, capPages, deniedPages)) {
    return <RequirePage page="overview"><Overview /></RequirePage>;
  }
  try { localStorage.setItem(HOME_ROUTE_KEY, "/leaders"); } catch { /* a hint only */ }
  primeLeaderTab("checklist");
  return <Navigate to="/leaders?tab=checklist" replace />;
}

/**
 * «Lider nazorati». On a leader's phone two menu entries open it on different
 * tabs («Bugun», «Natijam» — components/layout/leaderPhoneNav.js), and the page
 * reads `?tab=` once, when it mounts. So there a navigation the menu made
 * (`leaderMenu` in its history state) keys the page by that history entry: a
 * menu tap always lands on its tab, even onto the page already open, and Back
 * walks the entries. Everybody else: one key, as before.
 */
function LeadersRoute() {
  const location = useLocation();
  const leaderPhone = useLeaderPhone();
  const key = leaderPhone && location.state?.leaderMenu ? location.key : "page";
  return <Leaders key={key} />;
}

function LogoutOverlay() {
  const { countdown } = useAuth();
  const { t } = useLang();
  if (countdown === null) return null;
  return (
    <div className="modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)", paddingTop: "var(--tg-safe-top, 0px)", paddingBottom: "var(--tg-safe-bottom, 0px)" }}>
      <div className="modal-card text-center px-8 py-10 rounded-2xl"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)" }}>
        <div className="text-5xl font-bold mb-3" style={{ color: "var(--brand-text)" }}>
          {countdown}
        </div>
        <p className="text-sm" style={{ color: "var(--text-3)" }}>
          {t("common.signingOut")}
        </p>
      </div>
    </div>
  );
}

// Wraps app after auth is available so we can seed language from profile
function AppWithLang() {
  const { auth } = useAuth();
  const defaultLang = !localStorage.getItem("lang") && auth?.language
    ? auth.language
    : (localStorage.getItem("lang") || "uz");

  return (
    <LangProvider defaultLang={defaultLang}>
      <BrowserRouter>
        <FilterProvider>
         {/* Which PLANT the factory-aware pages report on. Above the routes on
             purpose: the selection is shared by all six of them, so navigating
             between them must never reset or contradict it. */}
         <FactoryProvider>
          <DocumentTitle />
          <LogoutOverlay />
          <FindInPage />
          {/* «Open in the app» — the website in a phone's browser, on a phone
              that has the Android app. Above the routes, so the login screen
              offers it too. */}
          <OpenInAppPrompt />
          {/* The 7 Dec password change, told once per device in a browser or
              the Android app — above the routes, so the sign-in screen people
              were sent back to shows it first. */}
          <PasswordNotice />
          {/* «Imtihon» — the dashboard exam's client engine: the mode switch, the
              current task and the bottom strip. Above the routes because Layout
              remounts per navigation; inside the router because it watches it. */}
          <ExamProvider>
          {/* «Yordamchi» — the AI assistant. Above the routes for the same
              reason as the exam engine: Layout remounts per navigation, and a
              conversation (and the side panel holding it) must survive the
              user moving between pages. Inside the exam provider, which hides
              it for the length of an exam. */}
          <AssistantProvider>
          <AssistantPanel />
          <VoiceOrb />
          {/* Scoped ABOVE the routes and BELOW the shell: a page that throws
              is caught here, keeps the session alive, and clears itself the
              moment the user navigates somewhere else — no reload, nothing
              re-fetched. The boundary in App() below is the last resort for a
              provider blowing up, which is the only failure this one cannot
              reach. Outside Suspense on purpose, so a lazy chunk that rejects
              past lazyWithReload's own recovery still lands on the card
              instead of on a blank screen. */}
          <ScopedErrorBoundary>
          <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* Registration is a Telegram flow — it needs the bot to sign the
                profile claim. A browser landing here (a stale bookmark, a
                deep-link followed on a laptop) gets the password screen at "/"
                instead of a picker that can only 401. */}
            <Route path="/login" element={inTelegram() ? <Login /> : <Navigate to="/" replace />} />
            <Route path="/" element={<AuthGate><HomeRoute /></AuthGate>} />
            <Route path="/overview" element={<AuthGate><RequirePage page="overview"><Overview /></RequirePage></AuthGate>} />
            <Route path="/zagruzka" element={<AuthGate><RequirePage page="zagruzka"><Zagruzka /></RequirePage></AuthGate>} />
            <Route path="/leaderboard" element={<AuthGate><RequirePage page="leaderboard"><Leaderboard /></RequirePage></AuthGate>} />
            <Route path="/brigadir/:id" element={<AuthGate><RequirePage page="overview"><BrigadirProfile /></RequirePage></AuthGate>} />
            {/* «Odam soni» — one sidebar row per page, all on the `workers` key;
                «Tarkib» is admins only (its endpoint refuses everybody else). */}
            <Route path="/workers" element={<WorkersRedirect />} />
            <Route path="/workers/attendance" element={<AuthGate><RequirePage page="workers"><WorkersAttendance /></RequirePage></AuthGate>} />
            <Route path="/workers/movements" element={<AuthGate><RequirePage page="workers"><WorkersMovements /></RequirePage></AuthGate>} />
            <Route path="/workers/composition" element={<AuthGate><RequirePage page="workers-composition"><WorkersComposition /></RequirePage></AuthGate>} />
            <Route path="/doc-audit" element={<AuthGate><RequirePage page="doc-audit"><DocAudit /></RequirePage></AuthGate>} />
            <Route path="/plan" element={<AuthGate><RequirePage page="plan"><PlanFulfillment /></RequirePage></AuthGate>} />
            <Route path="/sku-history" element={<AuthGate><RequirePage page="sku-history"><SkuHistory /></RequirePage></AuthGate>} />
            <Route path="/plan-requests" element={<AuthGate><RequirePage page="plan-requests"><PlanRequests /></RequirePage></AuthGate>} />
            <Route path="/skus" element={<AuthGate><RequirePage page="skus"><Skus /></RequirePage></AuthGate>} />
            <Route path="/skus/view" element={<AuthGate><RequirePage page="skus"><SkuDetails /></RequirePage></AuthGate>} />
            <Route path="/ontime" element={<AuthGate><RequirePage page="ontime"><Ontime /></RequirePage></AuthGate>} />
            {/* «Trello tahlili» — ADMINS ONLY, not grantable (no page key). */}
            <Route path="/trello" element={<AuthGate><RequirePage page="trello"><TrelloAnalytics /></RequirePage></AuthGate>} />
            {/* «Audit jadvali» — ADMINS ONLY, not grantable (no page key). */}
            <Route path="/audit" element={<AuthGate><RequirePage page="audit"><AuditTable /></RequirePage></AuthGate>} />
            <Route path="/audits" element={<AuthGate><RequirePage page="audits"><Audits /></RequirePage></AuthGate>} />
            <Route path="/kru-audits" element={<AuthGate><RequirePage page="kru-audits"><KruAudits /></RequirePage></AuthGate>} />
            <Route path="/attestation" element={<AuthGate><RequirePage page="attestation"><Attestation /></RequirePage></AuthGate>} />
            {/* «Hisobotlar» — the period report. Page key `reports`: admin-only
                until the operator opens it on the Access tab. */}
            <Route path="/reports" element={<AuthGate><RequirePage page="reports"><Reports /></RequirePage></AuthGate>} />
            <Route path="/equipment" element={<AuthGate><RequirePage page="equipment"><Equipment /></RequirePage></AuthGate>} />
            <Route path="/equipment-clean" element={<AuthGate><RequirePage page="equipment-clean"><EquipmentClean /></RequirePage></AuthGate>} />
            <Route path="/defects" element={<AuthGate><RequirePage page="defects"><Defects /></RequirePage></AuthGate>} />
            <Route path="/brak" element={<AuthGate><RequirePage page="brak"><Brak /></RequirePage></AuthGate>} />
            <Route path="/hub-tasks" element={<AuthGate><RequirePage page="hub-tasks"><HubTasks /></RequirePage></AuthGate>} />
            {/* «Telegram → Claude» (docs/telegram-claude.md): the page, and the
                OAuth consent claude.ai sends a person to (no app shell). */}
            <Route path="/telegram-claude" element={<AuthGate><RequirePage page="telegram-claude"><TelegramClaude /></RequirePage></AuthGate>} />
            {/* «Mailing» (docs/mailing.md): each person's own @safiacorp.uz mailbox. */}
            <Route path="/mailing" element={<AuthGate><RequirePage page="mailing"><Mailing /></RequirePage></AuthGate>} />
            <Route path="/connect/claude" element={<AuthGate><RequirePage page="telegram-claude"><ConnectClaude /></RequirePage></AuthGate>} />
            <Route path="/hub-tasks/:id" element={<AuthGate><RequirePage page="hub-tasks"><HubTaskDetail /></RequirePage></AuthGate>} />
            <Route path="/tasker-results" element={<AuthGate><RequirePage page="tasker-results"><TaskerResults /></RequirePage></AuthGate>} />
            {/* «Tibbiy ko'rik» (docs/med-check.md): when each worker must go for the medical check. */}
            <Route path="/med-check" element={<AuthGate><RequirePage page="med-check"><MedCheck /></RequirePage></AuthGate>} />
            <Route path="/tech-call" element={<AuthGate><RequirePage page="tech-call"><TechCall /></RequirePage></AuthGate>} />
            <Route path="/med-check/today" element={<AuthGate><RequirePage page="med-check"><MedToday /></RequirePage></AuthGate>} />
            {/* «Klinika rejasi» was taken out on 2026-12-21 (the operator: «This page isn't needed») — an old link lands on «Bugun». */}
            <Route path="/med-check/plan" element={<Navigate to="/med-check/today" replace />} />
            <Route path="/med-check/trend" element={<AuthGate><RequirePage page="med-check"><MedTrend /></RequirePage></AuthGate>} />
            <Route path="/technologists" element={<AuthGate><RequirePage page="technologists"><TechEntry /></RequirePage></AuthGate>} />
            <Route path="/technologists/journal" element={<AuthGate><RequirePage page="technologists"><TechJournal /></RequirePage></AuthGate>} />
            <Route path="/technologists/report" element={<AuthGate><RequirePage page="technologists"><TechReport /></RequirePage></AuthGate>} />
            <Route path="/technologists/archive" element={<AuthGate><RequirePage page="technologists"><TechArchive /></RequirePage></AuthGate>} />
            <Route path="/technologists/problems" element={<AuthGate><RequirePage page="technologists"><TechProblems /></RequirePage></AuthGate>} />
            <Route path="/technologists/analytics" element={<AuthGate><RequirePage page="technologists"><TechAnalytics /></RequirePage></AuthGate>} />
            <Route path="/technologists/standards" element={<AuthGate><RequirePage page="technologists"><TechStandards /></RequirePage></AuthGate>} />
            <Route path="/technologists/cells" element={<AuthGate><RequirePage page="technologists"><TechCells /></RequirePage></AuthGate>} />
            <Route path="/technologists/rooms" element={<AuthGate><RequirePage page="technologists"><TechRooms /></RequirePage></AuthGate>} />
            <Route path="/ovens" element={<AuthGate><RequirePage page="ovens"><Ovens /></RequirePage></AuthGate>} />
            <Route path="/kitchen" element={<AuthGate><RequirePage page="kitchen"><Kitchen /></RequirePage></AuthGate>} />
            <Route path="/tokens" element={<AuthGate><RequirePage page="api"><ApiAccess /></RequirePage></AuthGate>} />
            {/* «Nomzodlarni baholash» — the supervisor-candidate panel. Page key
                `assessment`: admin-only until the operator opens it to judges. */}
            <Route path="/assessment" element={<AuthGate><RequirePage page="assessment"><Assessment /></RequirePage></AuthGate>} />
            <Route path="/assessment/:id" element={<AuthGate><RequirePage page="assessment"><AssessmentGrade /></RequirePage></AuthGate>} />
            {/* «Xodim kartasi» — one person of the plant (/people/:employeeId).
                `people`: admin-only until the operator opens it on the Access tab. */}
            <Route path="/people" element={<AuthGate><RequirePage page="people"><People /></RequirePage></AuthGate>} />
            <Route path="/people/:employeeId" element={<AuthGate><RequirePage page="people"><People /></RequirePage></AuthGate>} />
            <Route path="/downtime" element={<AuthGate><RequirePage page="downtime"><Downtime /></RequirePage></AuthGate>} />
            <Route path="/idle-solutions" element={<AuthGate><RequireRoles roles={["admin", ...idleSolutionsRoles()]} cap="page.admin.idle-solutions"><IdleSolutions /></RequireRoles></AuthGate>} />
            <Route path="/staff" element={<AuthGate><RequirePage page="staff"><Staff /></RequirePage></AuthGate>} />
            <Route path="/daily" element={<AuthGate><RequirePage page="daily"><Daily /></RequirePage></AuthGate>} />
            <Route path="/shift-daily" element={<AuthGate><RequirePage page="shift-daily"><ShiftDaily /></RequirePage></AuthGate>} />
            <Route path="/containers" element={<AuthGate><RequirePage page="containers"><Containers /></RequirePage></AuthGate>} />
            {/* «Konteyner berish» — page key `container-flow` (AXO's steps; the rest admin-only). */}
            <Route path="/containers/flow" element={<AuthGate><RequirePage page={["container-flow", "container-logistics", "container-receive", "container-watch", "container-extra"]}><ContainerFlow /></RequirePage></AuthGate>} />
            {/* «Konteyner taqsimlash» — the logistics side as its own page (2026-11-21); a
                logistics-only viewer opening /containers/flow is sent here by the page. */}
            <Route path="/containers/split" element={<AuthGate><RequirePage page="container-logistics"><ContainerFlow side="logistics" /></RequirePage></AuthGate>} />
            <Route path="/containers/bolims" element={<AuthGate><RequirePage page="container-bolims"><ContainerBolims /></RequirePage></AuthGate>} />
            <Route path="/production" element={<AuthGate><RequirePage page="production"><Production /></RequirePage></AuthGate>} />
            <Route path="/trudoyomkost" element={<AuthGate><RequirePage page="trudoyomkost"><Trudoyomkost /></RequirePage></AuthGate>} />
            <Route path="/leaders" element={<AuthGate><RequirePage page="leaders"><LeadersRoute /></RequirePage></AuthGate>} />
            {/* One leader's verified day. AUTH-ONLY, deliberately not page-gated:
                it is the destination of the verification DM, and the brigadir
                being told their unit's score is often somebody nobody granted
                the /leaders page to. The backend scopes the row itself. */}
            <Route path="/leaders/report/:uid" element={<AuthGate><LeaderDayReport /></AuthGate>} />
            {/* One brigadir's whole day — every leader's report in one place.
                Where the brigadir's day digest DM lands, so AUTH-ONLY for the
                same reason; the backend scopes the unit itself. */}
            <Route path="/leaders/unit-report/:mid/:date" element={<AuthGate><LeaderUnitReport /></AuthGate>} />
            {/* One objection's or late proof's CHAT (2026-09-26) — the ruling
                buttons, the evidence, then the conversation. Where the Telegram
                «Open chat» button lands, so AUTH-ONLY for the same reason as the
                day report; the backend scopes the row and its parties itself. */}
            <Route path="/leaders/appeal/:kind/:id" element={<AuthGate><LeaderAppeal /></AuthGate>} />
            {/* The retired per-shift admin copies and the bot-only page they
                replaced — old bookmarks and Telegram buttons land on the one
                merged page, whose Smena filter does the narrowing now. */}
            <Route path="/leaders-shift1" element={<Navigate to="/leaders" replace />} />
            <Route path="/leaders-shift2" element={<Navigate to="/leaders" replace />} />
            <Route path="/leaders-bot" element={<Navigate to="/leaders" replace />} />
            <Route path="/cells" element={<AuthGate><RequirePage page="cells"><Cells /></RequirePage></AuthGate>} />
            {/* One cell's card — where every CellLink on the platform lands.
                Auth-only on purpose (like /profile): cells are pressable from
                attendance, setup times, production and quality, so the page
                must open for viewers who don't hold the /cells register page.
                The read endpoint is gated the same way; every write keeps its
                own capability/admin guard. */}
            <Route path="/cells/:id" element={<AuthGate><CellDetails /></AuthGate>} />
            {/* a registrant's Telegram profile — the bot's «Profilni ko'rish» button (docs/registration.md) */}
            <Route path="/tg-user/:tid" element={<AuthGate><RequirePage page="tg-user"><TgProfile /></RequirePage></AuthGate>} />
            <Route path="/kaizen" element={<AuthGate><RequirePage page="kaizen"><Kaizen /></RequirePage></AuthGate>} />
            <Route path="/notion-tasks" element={<AuthGate><RequirePage page="notion-tasks"><NotionTasks /></RequirePage></AuthGate>} />
            <Route path="/quality" element={<AuthGate><RequirePage page="quality"><Quality /></RequirePage></AuthGate>} />
            <Route path="/concerns" element={<AuthGate><RequirePage page="concerns"><Concerns /></RequirePage></AuthGate>} />
            <Route path="/cell-concerns" element={<AuthGate><RequirePage page="cell-concerns"><CellConcerns /></RequirePage></AuthGate>} />
            <Route path="/leaders-kpi" element={<AuthGate><RequirePage page="leaders-kpi"><LeadersKpi /></RequirePage></AuthGate>} />
            <Route path="/brigadirs-kpi" element={<AuthGate><RequirePage page="brigadirs-kpi"><BrigadirsKpi /></RequirePage></AuthGate>} />
            <Route path="/worker-concerns" element={<KpiTabRedirect tab="concerns" />} />
            <Route path="/tasks" element={<AuthGate><RequirePage page="tasks"><Tasks /></RequirePage></AuthGate>} />
            {/* Retired 2026-09-04: both tiers of the task board live on /tasks. A bot
                deep-link or a bookmark onto the old page lands on the merged one. */}
            <Route path="/brigadir-tasks" element={<Navigate to="/tasks" replace />} />
            <Route path="/activity" element={<AuthGate><RequirePage page="activity"><UsersActivity /></RequirePage></AuthGate>} />
            <Route path="/setup-times" element={<AuthGate><RequirePage page="setup"><SetupTimes /></RequirePage></AuthGate>} />
            <Route path="/idle-cell" element={<AuthGate><RequirePage page="idle-cell"><IdleCell /></RequirePage></AuthGate>} />
            {/* «Mening toifam» lived here for a few hours on 2026-09-10 and was
                withdrawn: a «Kutish mas'uli» reads /downtime and /idle-cell
                narrowed to their own categories instead. Redirected rather than
                404-ed — a bookmark, a DM link or a tab left open on the old
                bundle must land on the register, not on a dead end. */}
            <Route path="/idle-owner" element={<Navigate to="/downtime" replace />} />
            <Route path="/zagruzka-cell" element={<AuthGate><RequirePage page="zagruzka-cell"><ZagruzkaCell /></RequirePage></AuthGate>} />
            <Route path="/live" element={<AuthGate><RequirePage page="live"><LiveOverview /></RequirePage></AuthGate>} />
            <Route path="/kelish" element={<AuthGate><RequirePage page="kelish"><Kelish /></RequirePage></AuthGate>} />
            <Route path="/turnover" element={<KpiTabRedirect tab="turnover" />} />
            <Route path="/foreign-objects" element={<KpiTabRedirect tab="foreign" />} />
            <Route path="/arc" element={<AuthGate><RequirePage page="arc"><Arc /></RequirePage></AuthGate>} />
            {/* The two ARC pages are ONE from 2026-10-05 — /arc reads both apps. */}
            <Route path="/arc-legacy" element={<Navigate to="/arc" replace />} />
            {/* «Ta'lim». The watch page is its own route rather than a modal so the
                lesson DM can link straight at it, the back button works, and a leader
                can send a colleague the lesson they were both assigned. */}
            <Route path="/education" element={<AuthGate><RequirePage page="education"><Education /></RequirePage></AuthGate>} />
            <Route path="/education/:id" element={<AuthGate><RequirePage page="education"><EducationLesson /></RequirePage></AuthGate>} />
            {/* A guide — a designed handbook a «Materiallar» link opens in the app.
                It follows the audience of the materials that open it, so the page
                asks the server itself (2026-12-22) — no page key could answer. */}
            <Route path="/education/guide/:slug" element={<AuthGate><EducationGuide /></AuthGate>} />
            {/* «Ta'lim» with NO sign-in, for workers without a profile (2026-12-23):
                the secret code in the address is the whole key, checked by the server. */}
            <Route path="/talim/:code" element={<PublicEducation />} />
            <Route path="/talim/:code/lesson/:id" element={<PublicEducation />} />
            <Route path="/talim/:code/guide/:slug" element={<EducationGuide />} />
            {/* «Imtihon» — the dashboard exam a leader sits; a supervisor reads their unit. */}
            <Route path="/exam" element={<AuthGate><RequirePage page="exam"><Exam /></RequirePage></AuthGate>} />
            {/* Safia Honors — gamification design preview, admin-only demo (no page-access key). */}
            <Route path="/gamification" element={<AuthGate><RequirePage page="gamification"><Gamification /></RequirePage></AuthGate>} />
            {/* «Maqsadlar» — goal board test screen, admin-only (no page-access key); goals live per profile in ui-prefs. */}
            <Route path="/targets" element={<AuthGate><RequirePage page="targets"><Targets /></RequirePage></AuthGate>} />
            <Route path="/targets/:id" element={<AuthGate><RequirePage page="targets"><TargetGoal /></RequirePage></AuthGate>} />
            {/* «Verifix to'g'irlash · Jonli» was retired on 2026-10-06 once /staff read
                live days itself. Its links (Telegram cards, bell rows) carry
                ?tab=&unit=&date=, which /staff reads, so the redirect keeps them. */}
            <Route path="/staff-live" element={<StaffLiveRedirect />} />
            <Route path="/verifix" element={<Navigate to="/verifix/api" replace />} />
            <Route path="/verifix/api" element={<AuthGate><RequirePage page="verifix-test"><VfxApiMap /></RequirePage></AuthGate>} />
            <Route path="/verifix/employees" element={<AuthGate><RequirePage page="verifix-test"><VfxEmployees /></RequirePage></AuthGate>} />
            <Route path="/verifix/jobs" element={<AuthGate><RequirePage page="verifix-test"><VfxJobs /></RequirePage></AuthGate>} />
            <Route path="/verifix/timesheet" element={<AuthGate><RequirePage page="verifix-test"><VfxTimesheet /></RequirePage></AuthGate>} />
            <Route path="/verifix/hr" element={<AuthGate><RequirePage page="verifix-test"><VfxHrMoves /></RequirePage></AuthGate>} />
            <Route path="/verifix/timebooks" element={<AuthGate><RequirePage page="verifix-test"><VfxTimebooks /></RequirePage></AuthGate>} />
            <Route path="/verifix/shifts" element={<AuthGate><RequirePage page="verifix-test"><VfxShifts /></RequirePage></AuthGate>} />
            {/* Removed pages land on the map: «Ish haqi» (wages are off, 2026-10-03) and seven
                more on 2026-10-04 — their methods stay readable on the map's raw viewer. */}
            {["payroll", "structure", "marks", "onsite", "devices", "requests", "absences", "incidents"].map((p) => (
              <Route key={p} path={`/verifix/${p}`} element={<Navigate to="/verifix/api" replace />} />
            ))}
            <Route path="/verifix/dictionaries" element={<AuthGate><RequirePage page="verifix-test"><VfxDictionaries /></RequirePage></AuthGate>} />
            {/* Own profile — every approved role has one, so no page-access
                gate: it is identity, not a data page. */}
            <Route path="/profile" element={<AuthGate><Profile /></AuthGate>} />
            {/* The bell's full page — auth-only like /profile: every session has notifications. */}
            <Route path="/notifications" element={<AuthGate><Notifications /></AuthGate>} />
            {/* Access is the SERVER's answer (/api/assistant/me): the
                `assistant` page, or a tab an admin opened as somebody else. */}
            <Route path="/assistant" element={<AuthGate><Assistant /></AuthGate>} />
            {/* Admin management view of one profile — where the Profiles tab
                rows navigate instead of opening an edit modal. */}
            <Route path="/profile/:ptype/:pid" element={<AuthGate><RequireProfilesManage><Profile /></RequireProfilesManage></AuthGate>} />
            {/* The admin app — every page its own route (/panel/<id>), /panel
                its home; /admin/upload?tab=… is the old address. */}
            <Route path="/panel" element={<AuthGate><AdminHome /></AuthGate>} />
            <Route path="/panel/:id" element={<AuthGate><PanelRoute /></AuthGate>} />
            <Route path="/admin/upload" element={<LegacyAdminRedirect />} />
            {/* /broadcast mini-app recipient picker — opened from the bot's inline
                button; admin membership is enforced server-side (active role may
                not be "admin"), and it renders its own minimal, non-fullscreen UI. */}
            <Route
              path="/broadcast-receivers"
              element={<AuthGate><BroadcastReceivers /></AuthGate>}
            />
            {/* The in-app camera a leader shoots checklist proofs with, opened
                from the bot's web_app button on a camera task. AUTH-ONLY and
                deliberately not page-gated, like /leaders/report/:uid: the
                leader filing the proof holds no /leaders grant, and a button
                the platform told them to press must not land on "no access".
                The backend scopes every read and write to the leader profiles
                the calling account actually holds. Outside Layout because it
                is a full-screen camera — a sidebar over a viewfinder would be
                the only chrome on the platform nobody could use. */}
            <Route path="/proof/camera" element={<AuthGate><ProofCamera /></AuthGate>} />
            {/* One broadcast's record — where every history row lands, and where
                a completed send hands off to watching it. RequireTab matches
                the backend: every /api/broadcast read asks admin.tab.broadcast. */}
            <Route
              path="/broadcast/:id"
              element={<AuthGate><RequireTab tab="broadcast"><BroadcastRecord /></RequireTab></AuthGate>}
            />
            <Route path="/admin" element={<Navigate to="/panel" replace />} />
            {/* Catch-all. Must stay LAST — it matches whatever nothing above
                did. Behind AuthGate so a signed-out visitor on a bad URL gets
                the login screen (and keeps their deep link), not a 404. */}
            <Route path="*" element={<AuthGate><NotFound /></AuthGate>} />
          </Routes>
          </Suspense>
          </ScopedErrorBoundary>
          </AssistantProvider>
          </ExamProvider>
         </FactoryProvider>
        </FilterProvider>
      </BrowserRouter>
    </LangProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <AuthProvider>
            <GhostProvider>
              <AppWithLang />
            </GhostProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
