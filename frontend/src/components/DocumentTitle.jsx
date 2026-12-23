import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useLang } from "../context/LangContext";
import { useAuth } from "../context/AuthContext";
import { usesLauncher } from "../utils/launcherRoles";

const APP_NAME = "Safia IMS";
const SEP = " · "; // U+00B7 — the same separator the nav labels already use

// App language → the BCP-47 tag <html lang> takes. The document ships as
// lang="en" (index.html has to declare something before the bundle runs) while
// the UI is almost always Uzbek or Russian, and that mismatch is exactly what
// makes a browser offer to translate the page — a translation rewrites text
// nodes in place, desynchronises React's DOM and kills the page on the next
// commit. `translate="no"` refuses the offer; this removes the reason for it.
const HTML_LANG = { uz: "uz", uz_cyrl: "uz-Cyrl", ru: "ru", en: "en" };

// Route → the i18n key that NAMES it. Deliberately the very keys the sidebar
// renders, so renaming a page (or translating it) renames the browser tab too
// and the two can never drift. Routes the sidebar does not list name themselves
// from the key their own page already shows as its heading.
//
// Lookup is exact first, then by first path segment — that is what covers
// "/brigadir/:id" with one entry. The admin app's pages (/panel/<id>) are named
// by their own entry in config/adminNav.js — see adminTitleKey below.
const TITLE_KEYS = {
  "/":                 "nav.overview",
  "/overview":         "nav.overview",
  "/zagruzka":         "nav.zagruzka",
  "/leaderboard":      "nav.leaderboard",
  "/gamification":     "nav.gamification",
  "/workers":          "nav.workers",
  "/workers/attendance":  "nav.workersAttendance",
  "/workers/movements":   "nav.workersMovements",
  "/workers/composition": "nav.workersComposition",
  "/plan":             "nav.planFulfillment",
  "/downtime":         "nav.idleTime",
  "/staff":            "nav.staff",
  "/daily":            "nav.daily",
  "/production":       "nav.production",
  "/trudoyomkost":     "nav.trudoyomkost",
  "/leaders":          "nav.leaders",
  "/cells":            "nav.cells",
  "/kaizen":           "nav.kaizen",
  "/notion-tasks":     "nav.notionTasks",
  "/quality":          "nav.quality",
  "/concerns":         "nav.concerns",
  "/tasks":            "nav.tasks",
  "/activity":         "nav.activity",
  "/setup-times":      "nav.setupTimes",
  "/idle-cell":        "nav.idleCell",
  "/zagruzka-cell":    "nav.zagruzkaCell",
  "/live":             "nav.live",
  "/arc":              "nav.arc",
  "/education":        "nav.education",
  "/talim":            "nav.education",
  "/exam":             "nav.exam",
  "/login":            "login.title",
  "/broadcast-receivers": "admin.tabBroadcast",
  // Segment roots — "/brigadir/12" and friends land here.
  "/brigadir":         "profile.title",
  "/admin":            "nav.admin",
  "/panel":            "nav.admin",
};

function keyForPath(pathname) {
  if (TITLE_KEYS[pathname]) return TITLE_KEYS[pathname];
  return TITLE_KEYS[`/${pathname.split("/")[1]}`] || null;
}

// The admin pages' keys come from ADMIN_NAV, THE register — fetched on the
// first /panel/<id> visit rather than imported, so its icons stay out of the
// boot chunk (it rides in the Layout chunk the page loads anyway).
let adminNav = null;
function useAdminTitleKey(pathname) {
  const [, setLoaded] = useState(Boolean(adminNav));
  const id = pathname.startsWith("/panel/") ? pathname.split("/")[2] : null;
  useEffect(() => {
    if (!id || adminNav) return;
    let live = true;
    import("../config/adminNav").then((m) => { adminNav = m.ADMIN_NAV; if (live) setLoaded(true); }).catch(() => {});
    return () => { live = false; };
  }, [id]);
  return id && adminNav ? adminNav.find((n) => n.id === id)?.labelKey ?? null : null;
}

// Keeps <title> in step with the route and the language. Mounted once inside
// the router; renders nothing.
export default function DocumentTitle() {
  const { pathname } = useLocation();
  const { t, lang } = useLang();
  const { auth, loading } = useAuth();

  // The browser password screen renders in place of whatever route is in the
  // address bar, so naming that route would label the tab with a page the
  // visitor cannot see yet.
  const gated = !pathname.startsWith("/talim/") && (loading || auth?.status === "web_login");

  // An admin's and a top-manager's «/» is the app launcher (App.jsx
  // HomeRoute), not the overview.
  const launcher = pathname === "/" && usesLauncher(auth?.role);
  const adminKey = useAdminTitleKey(pathname);

  useEffect(() => {
    const key = gated ? null : launcher ? "apps.title" : adminKey || keyForPath(pathname);
    // t() echoes an unknown key back — never put that in the tab.
    const page = key ? t(key) : "";
    document.title = page && page !== key ? APP_NAME + SEP + page : APP_NAME;
    document.documentElement.lang = HTML_LANG[lang] || "uz";
    // `t` re-identifies when the language changes AND when the DB translation
    // overrides land, so both reach the tab without a navigation.
  }, [pathname, t, lang, gated, launcher, adminKey]);

  return null;
}
