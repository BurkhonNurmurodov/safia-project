import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import Sidebar from "./Sidebar";
import BrandLogo from "../ui/BrandLogo";
import { useTheme } from "../../context/ThemeContext";
import { useLang } from "../../context/LangContext";
import { useAuth } from "../../context/AuthContext";
import { useGhost } from "../../context/GhostContext";
import { Sun, Moon, Menu, Check, LogOut, Ghost, Globe, UserRound, UserPlus, Loader2, UserRoundCog, Download, Share, LayoutGrid } from "lucide-react";
import SegmentedToggle from "../ui/SegmentedToggle";
import { Link, useNavigate, useLocation } from "react-router-dom";
import NotificationBell from "../notifications/NotificationBell";
import GlobalSearch from "./GlobalSearch";
import useIsMobile from "../../hooks/useIsMobile";
import { AssistantButton } from "../assistant/AssistantPanel";
import ProfileAvatar, { useMyProfileDetails } from "../ui/ProfileAvatar";
import AddProfileModal from "./AddProfileModal";
import UpdatePrompt from "./UpdatePrompt";
import UpdateRing from "./UpdateRing";
import ServerRestartNotice from "./ServerRestartNotice";
import ExamBand from "../exam/ExamBand";
import OfflineBand from "./OfflineBand";
import { usePwaInstall } from "../../hooks/usePwaInstall";
import useActivityPing from "../../hooks/useActivityPing";
import useLeaveRef from "../../hooks/useLeaveRef";
import { useTranslit } from "../../utils/transliterate";
import { useCapabilities } from "../../hooks/useCapabilities";
import { ROLE_LABEL_KEYS } from "../../config/pages";
import { usesLauncher } from "../../utils/launcherRoles";
import { ScopedErrorBoundary } from "../ui/ErrorBoundary";
import { LeaveGuardProvider } from "./LeaveGuard";
import HeaderBack from "./HeaderBack";
import { PageBackCtx } from "../../hooks/usePageBack";
import useLeaderPhone from "../../hooks/useLeaderPhone";
import { ALL_LINKS, linkKey } from "../../config/navLinks";
import { jobOfScreen, useLeaderTab } from "./leaderPhoneNav";
import { shellText } from "./shellPhoneText";

// ─── helpers ──────────────────────────────────────────────────────────────────

const LANG_FLAGS = { uz: "🇺🇿", uz_cyrl: "🇺🇿", ru: "🇷🇺", en: "🇬🇧" };
const LANG_NAMES = { uz: "O'zbekcha", uz_cyrl: "Ўзбекча", ru: "Русский", en: "English" };
const langLabel = (code) => (code === "uz_cyrl" ? "ЎЗ" : code.toUpperCase());

// Shared header icon-button look (bell-sized, 15px glyph).
const iconBtnStyle = (active) => ({
  background: active ? "var(--brand)" : "var(--bg-inner)",
  border: `1px solid ${active ? "var(--brand)" : "var(--border)"}`,
  color: active ? "#fff" : "var(--text-2)",
});

// ─── UserProfile ──────────────────────────────────────────────────────────────
// Avatar in the header that opens a popover: my profile, role switch, add
// profile, sign out. From md up, language, theme and ghost sit directly on the
// header bar (the Settings modal is gone); on a PHONE they live here instead —
// see PhonePrefs — because three utility icons beside the bell left the page
// title a hundred pixels and cut it to «AI qaroriga nor…», on every page.

function UserProfile() {
  const { auth, switchRole, leaveRole, logout, webSession, botUsername,
          webProfiles, addWebProfile, switchWebProfile } = useAuth();
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // A profile holding a special role is called by IT, not by its category
  // (the operator, 2026-12-02) — the category stays in the hover text.
  const { special, specialOf } = useCapabilities();
  const [confirmLogout, setConfirmLogout] = useState(false);
  // { username, expired } while the credential dialog is up; null when closed.
  const [addProfile, setAddProfile] = useState(null);
  const [switching, setSwitching] = useState("");
  const ref = useRef(null);
  // The menu drops out of the avatar and eases back; the sign-out question
  // opens and closes like any dialog (motion system, index.css).
  const leaveMenu = useLeaveRef();
  const leaveConfirm = useLeaveRef();
  const { data: me } = useMyProfileDetails();
  const pwa = usePwaInstall();
  // A leader's phone: adding a profile is rarely their need — kept, quieter,
  // under the preferences rather than between their profile and them.
  const leaderPhone = useLeaderPhone();
  // Avatars a size up on a phone, so their initials reach 12px.
  const phoneUi = useIsMobile(768);
  const av = phoneUi ? 36 : 32;

  useEffect(() => {
    function onDown(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  if (!auth || auth.status !== "approved") return null;

  const name   = tl(auth.full_name || "");
  const tkey   = ROLE_LABEL_KEYS[auth.role];
  const category = tkey ? t(tkey) : (auth.role ?? "");
  const role   = special.length ? special.map(tx).join(" · ") : category;
  const others = (auth.roles ?? []).filter(r => r.id !== auth.active_role_ref);
  // Browser only: the other profiles this machine is signed in as. `roles` is
  // always empty on a web session, so these never appear alongside each other.
  const activeUsername = auth.web_login?.username || "";
  const walletOthers = webSession
    ? (webProfiles ?? []).filter(p => p.username !== activeUsername)
    : [];

  /** Switch to a wallet profile. A dead stored token reopens the credential
   *  dialog on that username instead of dropping the row. */
  async function pickWebProfile(username) {
    if (switching) return;
    setSwitching(username);
    const r = await switchWebProfile(username);
    if (r?.ok) return;             // the page is reloading — leave the menu as it is
    setSwitching("");
    setOpen(false);
    setAddProfile({ username, expired: true });
  }

  const rowHover = {
    onMouseEnter: (e) => { e.currentTarget.style.background = "var(--bg-inner)"; },
    onMouseLeave: (e) => { e.currentTarget.style.background = ""; },
  };

  // Add new profile.
  // In Telegram this runs the bot's register flow (language → web form
  // → phone number): navigating to /login in-app would skip the bot's
  // contact request, so open the bot deep link instead.
  // In a BROWSER a profile is proven by its own username + password, so
  // ask for the credential here and keep the current profile signed in
  // beside it. On a leader's phone it is the quiet row under the
  // preferences (muted ink); everywhere else it sits where it always did.
  const addProfileRow = (
    <button
      onClick={() => {
        setOpen(false);
        if (webSession) {
          setAddProfile({ username: "", expired: false });
          return;
        }
        const tg = window.Telegram?.WebApp;
        if (tg?.openTelegramLink && botUsername) {
          tg.openTelegramLink(`https://t.me/${botUsername}?start=register`);
        } else {
          navigate("/login");
        }
      }}
      className="w-full flex items-center gap-3 px-4 py-3 max-md:py-3.5 text-xs"
      style={{ color: leaderPhone ? "var(--text-3)" : "var(--text-2)", borderBottom: "1px solid var(--border)" }}
      {...rowHover}
    >
      <UserPlus size={14} />
      <span>{t("menu.addProfile") || "Add new profile"}</span>
    </button>
  );

  return (
    <div className="relative flex-shrink-0" ref={ref}>
      <button onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 max-md:w-11 max-md:h-11 max-md:justify-center max-md:-mr-1.5"
        aria-label={phoneUi ? name : undefined}>
        <div className="hidden md:block leading-tight text-right">
          <div className="text-xs font-semibold" style={{ color: "var(--text-1)" }}>{name}</div>
          <div className="text-[10px]" style={{ color: "var(--text-3)" }} title={special.length ? category : undefined}>{role}</div>
        </div>
        <ProfileAvatar name={name} colorKey={auth.full_name || ""}
                       profileKey={me?.profile_key} photoVer={me?.photo_ver} size={av} />
      </button>

      {open && (
        <div
          ref={leaveMenu}
          className="pop absolute right-0 mt-2 z-50 rounded-xl"
          style={{
            transformOrigin: "100% 0",
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            boxShadow: "0 8px 24px rgba(0,0,0,.15)",
            minWidth: 220,
            // Room for the phone preferences' toggles (PhonePrefs), capped at
            // the screen so the popover never runs off its left edge.
            width: "min(288px, calc(100vw - 24px))",
            // An account may hold many profiles, and the popover is anchored in a
            // header the page cannot scroll: past ~4 rows the tail (sign out
            // included) fell off the bottom of a phone screen unreachable.
            maxHeight: "min(72vh, 560px)",
            overflowX: "hidden",
            overflowY: "auto",
          }}
        >
          {/* Active profile at top */}
          <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
            <ProfileAvatar name={name} colorKey={auth.full_name || ""}
                           profileKey={me?.profile_key} photoVer={me?.photo_ver} size={av} />
            {/* On a phone the whole name wraps to a second line — a leader's
                35-character name ended in «…» and it is the one place they
                read it whole. */}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold md:truncate max-md:line-clamp-2 max-md:break-words max-md:leading-snug" style={{ color: "var(--text-1)" }}>{name}</div>
              <div className="text-[10px] max-md:text-xs truncate" style={{ color: "var(--text-3)" }} title={special.length ? category : undefined}>{role}</div>
            </div>
            <Check size={14} style={{ color: "var(--brand-text)", flexShrink: 0 }} />
          </div>

          {/* My profile — the page itself */}
          <button
            onClick={() => { setOpen(false); navigate("/profile"); }}
            className="w-full flex items-center gap-3 px-4 py-3 max-md:py-3.5 text-xs"
            style={{ color: "var(--text-2)", borderBottom: "1px solid var(--border)" }}
            {...rowHover}
          >
            <UserRound size={14} />
            <span>{t("profile.myProfile")}</span>
          </button>

          {/* Other profiles */}
          {others.map(r => {
            const rName     = tl(r.full_name || "");
            const rTkey     = ROLE_LABEL_KEYS[r.role];
            const rCategory = rTkey ? t(rTkey) : (r.role ?? "");
            const rRole     = specialOf[r.profile_key]?.length ? specialOf[r.profile_key].map(tx).join(" · ") : rCategory;
            const isPending = r.status === "pending";
            return (
              <button
                key={r.id}
                disabled={isPending}
                onClick={() => { switchRole(r.id); setOpen(false); }}
                className="w-full flex items-center gap-3 px-4 py-3 text-left"
                style={{
                  borderBottom: "1px solid var(--border)",
                  opacity: isPending ? 0.55 : 1,
                  cursor: isPending ? "default" : "pointer",
                }}
                onMouseEnter={e => { if (!isPending) e.currentTarget.style.background = "var(--bg-inner)"; }}
                onMouseLeave={e => { e.currentTarget.style.background = ""; }}
              >
                <ProfileAvatar name={rName} colorKey={r.full_name || ""}
                               profileKey={r.profile_key} photoVer={r.photo_ver} size={av} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold truncate" style={{ color: "var(--text-1)" }}>{rName}</div>
                  <div className="text-[10px] max-md:text-xs truncate flex items-center gap-1.5" style={{ color: "var(--text-3)" }}>
                    {rRole}
                    {isPending && (
                      <span
                        className="text-[9px] max-md:text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                        style={{ background: "rgba(234,179,8,0.15)", color: "#eab308", border: "1px solid rgba(234,179,8,0.3)" }}
                      >
                        {t("roles.pending")}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {/* Other profiles signed in on this browser. Tapping one swaps the
              session to the token already held for it — no password, which is
              the point of the wallet. */}
          {walletOthers.map(p => {
            const pName = tl(p.full_name || "");
            const pTkey = ROLE_LABEL_KEYS[p.role];
            const pRole = pTkey ? t(pTkey) : (p.role ?? "");
            const busy  = switching === p.username;
            return (
              <button
                key={p.username}
                disabled={Boolean(switching)}
                onClick={() => pickWebProfile(p.username)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left"
                style={{
                  borderBottom: "1px solid var(--border)",
                  opacity: switching && !busy ? 0.55 : 1,
                  cursor: switching ? "default" : "pointer",
                }}
                onMouseEnter={e => { if (!switching) e.currentTarget.style.background = "var(--bg-inner)"; }}
                onMouseLeave={e => { e.currentTarget.style.background = ""; }}
              >
                <ProfileAvatar name={pName} colorKey={p.full_name || ""}
                               profileKey={p.profile_key} photoVer={p.photo_ver} size={av} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold truncate" style={{ color: "var(--text-1)" }}>{pName}</div>
                  <div className="text-[10px] max-md:text-xs truncate" style={{ color: "var(--text-3)" }}>
                    {pRole} · {p.username}
                  </div>
                </div>
                {busy && <Loader2 size={13} className="animate-spin flex-shrink-0" style={{ color: "var(--text-3)" }} />}
              </button>
            );
          })}

          {!leaderPhone && addProfileRow}

          {/* Install as an app — the browser door only (usePwaInstall answers
              false for both inside Telegram). Chrome/Edge hand the page a
              beforeinstallprompt that utils/pwa.js holds for this tap; iOS
              fires no event, so its row is a hint naming the share-sheet route
              rather than a button that would do nothing. Gone once the app is
              running installed. */}
          {pwa.canInstall && (
            <button
              onClick={() => { setOpen(false); pwa.install(); }}
              className="w-full flex items-center gap-3 px-4 py-3 max-md:py-3.5 text-xs"
              style={{ color: "var(--text-2)", borderBottom: "1px solid var(--border)" }}
              {...rowHover}
            >
              <Download size={14} />
              <span>{t("menu.installApp")}</span>
            </button>
          )}
          {pwa.iosHint && (
            <div
              className="w-full flex items-start gap-3 px-4 py-3 text-xs"
              style={{ color: "var(--text-2)", borderBottom: "1px solid var(--border)" }}
            >
              <Share size={14} className="mt-0.5 flex-shrink-0" />
              <span className="min-w-0">
                <span className="block">{t("menu.installApp")}</span>
                <span className="block mt-0.5 text-[10px] max-md:text-xs" style={{ color: "var(--text-3)" }}>
                  {t("menu.installHintIos")}
                </span>
              </span>
            </div>
          )}

          <PhonePrefs />
          {leaderPhone && addProfileRow}

          {/* Sign out.
              In Telegram this is an UNREGISTER: it drops the profile binding
              and the person has to /start again. In a browser it must only
              end the session — reading "sign out" on a website as "delete my
              account" would be indefensible — so the confirm is skipped and
              logout() just clears the token. */}
          <button
            onClick={() => {
              setOpen(false);
              if (webSession) logout();
              else setConfirmLogout(true);
            }}
            className="w-full flex items-center gap-3 px-4 py-3 max-md:py-3.5 text-xs"
            style={{ color: "var(--text-3)" }}
            onMouseEnter={e => e.currentTarget.style.color = "#ef4444"}
            onMouseLeave={e => e.currentTarget.style.color = "var(--text-3)"}
          >
            <LogOut size={14} />
            <span>{t("nav.signOut")}</span>
          </button>
        </div>
      )}

      {addProfile && (
        <AddProfileModal
          open
          presetUsername={addProfile.username}
          expired={addProfile.expired}
          onClose={() => setAddProfile(null)}
          onAdded={addWebProfile}
        />
      )}

      {confirmLogout && (
        <div
          ref={leaveConfirm}
          className="modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setConfirmLogout(false)}
        >
          <div
            className="modal-card rounded-2xl p-6 flex flex-col gap-4"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-md)",
              boxShadow: "0 12px 40px rgba(0,0,0,.25)",
              minWidth: 280,
              maxWidth: 340,
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex flex-col gap-1">
              <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>
                {t("nav.signOutConfirmTitle")}
              </span>
              <span className="text-xs" style={{ color: "var(--text-3)" }}>
                {t("nav.signOutConfirmText")}
              </span>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setConfirmLogout(false)}
                className="px-4 py-2 max-md:py-3.5 rounded-lg text-xs font-medium"
                style={{
                  background: "var(--bg-inner)",
                  color: "var(--text-2)",
                  border: "1px solid var(--border)",
                }}
              >
                {t("nav.signOutCancel")}
              </button>
              <button
                onClick={() => { leaveRole(auth.active_role_ref); setConfirmLogout(false); }}
                className="px-4 py-2 max-md:py-3.5 rounded-lg text-xs font-medium text-white"
                style={{ background: "#ef4444" }}
              >
                {t("nav.signOutConfirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Phone preferences (inside the profile popover, below md) ─────────────────
// The same three settings the header carries from md up, as labelled
// SegmentedToggles — one tap each once the menu is open. Rare settings are
// what a menu is for; the header's width belongs to the page's title.
function PhonePrefs() {
  const { auth } = useAuth();
  const { lang, setLang, t, languages } = useLang();
  const { theme, toggle } = useTheme();
  const { ghost, toggleGhost } = useGhost();
  const row = (Icon, label, control, hint) => (
    <div>
      <div className="flex items-center gap-1.5 mb-1.5 text-xs font-semibold uppercase tracking-wider"
        style={{ color: "var(--text-3)" }}>
        <Icon size={12} className="flex-shrink-0" />{label}
      </div>
      {control}
      {hint && <p className="mt-1.5 text-xs leading-snug" style={{ color: "var(--text-3)" }}>{hint}</p>}
    </div>
  );
  return (
    <div className="md:hidden px-4 py-3 space-y-3" style={{ borderBottom: "1px solid var(--border)" }}>
      {row(Globe, t("filter.language") || "Language",
        <SegmentedToggle fill size="lg" value={lang} onChange={setLang}
          ariaLabel={t("filter.language") || "Language"}
          options={languages.map(({ code }) => ({ value: code, label: langLabel(code), title: LANG_NAMES[code] || code }))} />)}
      {row(theme === "dark" ? Moon : Sun, t("menu.theme"),
        <SegmentedToggle fill size="lg" value={theme} onChange={(v) => { if (v !== theme) toggle(); }}
          ariaLabel={t("menu.theme")}
          options={[
            { value: "light", label: <><Sun size={13} />{t("theme.optLight")}</> },
            { value: "dark", label: <><Moon size={13} />{t("theme.optDark")}</> },
          ]} />)}
      {auth?.role === "admin" && row(Ghost, t("ghost.mode"),
        <SegmentedToggle fill size="lg" value={ghost} onChange={(v) => { if (v !== ghost) toggleGhost(); }}
          ariaLabel={t("ghost.mode")}
          options={[{ value: false, label: t("ghost.off") }, { value: true, label: t("ghost.on") }]} />,
        t("ghost.hint"))}
    </div>
  );
}

// ─── Header controls: language · theme · ghost ────────────────────────────────
// These lived inside the old Settings modal; they are one-tap toggles, so they
// earn header cells of their own instead of a modal between the person and a
// theme switch. Sized to match the notifications bell (p-1.5, 15px glyph).
// md and up only — a phone reaches them through PhonePrefs.

function LangSwitcher() {
  const { lang, setLang, t, languages } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const leaveMenu = useLeaveRef();

  useEffect(() => {
    function onDown(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  return (
    <div className="relative flex-shrink-0" ref={ref}>
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1 p-1.5 rounded-lg transition-colors"
        style={iconBtnStyle(open)}
        title={t("filter.language") || "Language"}
        aria-label={t("filter.language") || "Language"}
      >
        <Globe size={15} />
        <span className="hidden md:inline text-[10px] font-bold leading-none">{langLabel(lang)}</span>
      </button>

      {open && (
        <div
          ref={leaveMenu}
          className="pop absolute right-0 mt-2 z-50 rounded-xl overflow-hidden"
          style={{
            transformOrigin: "100% 0",
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            boxShadow: "0 8px 24px rgba(0,0,0,.15)",
            minWidth: 170,
          }}
        >
          {languages.map(({ code }, i) => (
            <button
              key={code}
              onClick={() => { setLang(code); setOpen(false); }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs"
              style={{
                color: lang === code ? "var(--text-1)" : "var(--text-2)",
                fontWeight: lang === code ? 600 : 400,
                borderBottom: i < languages.length - 1 ? "1px solid var(--border)" : "none",
              }}
              onMouseEnter={e => e.currentTarget.style.background = "var(--bg-inner)"}
              onMouseLeave={e => e.currentTarget.style.background = ""}
            >
              <span>{LANG_FLAGS[code] || "🌐"}</span>
              <span className="flex-1 text-left">{LANG_NAMES[code] || langLabel(code)}</span>
              {lang === code && <Check size={13} style={{ color: "var(--brand-text)" }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeButton() {
  const { theme, toggle } = useTheme();
  const { t } = useLang();
  const next = theme === "dark" ? t("theme.light") : t("theme.dark");
  return (
    <button
      onClick={toggle}
      className="flex items-center justify-center p-1.5 rounded-lg transition-colors flex-shrink-0"
      style={iconBtnStyle(false)}
      title={next}
      aria-label={next}
    >
      {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}

function GhostButton() {
  const { auth } = useAuth();
  const { ghost, toggleGhost } = useGhost();
  const { t } = useLang();
  if (auth?.role !== "admin") return null;
  // On a phone the switch lives in the profile menu, but while it is ON it
  // stays on the bar too: a mode that silences every notification to the team
  // is a state an admin must be able to see without opening anything.
  return (
    <button
      onClick={toggleGhost}
      className={`${ghost ? "flex" : "hidden md:flex"} items-center justify-center p-1.5 rounded-lg transition-colors flex-shrink-0`}
      style={ghost
        ? { background: "#7c3aed", border: "1px solid #7c3aed", color: "#fff" }
        : iconBtnStyle(false)}
      title={ghost ? t("ghost.tooltipOn") : t("ghost.tooltipOff")}
      aria-label={t("ghost.label")}
      aria-pressed={ghost}
    >
      <Ghost size={15} />
    </button>
  );
}

// Telegram Desktop on Windows/Linux floats its window-control buttons (−□×)
// over the top-right corner of the WebApp. Detect and compensate.
const TG_PLATFORM = window.Telegram?.WebApp?.platform ?? "";
const IS_TDESKTOP = TG_PLATFORM === "tdesktop"; // Windows / Linux

// ─── Scroll memory ────────────────────────────────────────────────────────────
// The <main> viewport below is THE scroll container for every page, and Layout
// remounts on each route change (resetting scrollTop to 0). Remember the last
// position per pathname so returning to a page lands where the user left off.
// Mirrored to sessionStorage so it also survives the stale-version reload.
const scrollMemory = new Map(); // pathname -> scrollTop
const SCROLL_MEM_KEY = "page_scroll_mem";
try {
  const saved = JSON.parse(sessionStorage.getItem(SCROLL_MEM_KEY) || "{}");
  for (const [k, v] of Object.entries(saved)) scrollMemory.set(k, v);
} catch { /* corrupt/unavailable storage — start empty */ }
let scrollFlush = 0;
function rememberScroll(pathname, top) {
  scrollMemory.set(pathname, top);
  cancelAnimationFrame(scrollFlush);
  scrollFlush = requestAnimationFrame(() => {
    try {
      sessionStorage.setItem(SCROLL_MEM_KEY, JSON.stringify(Object.fromEntries(scrollMemory)));
    } catch { /* quota/blocked — in-memory map still works for this session */ }
  });
}

/**
 * The tab is signed in as somebody else — say so, on every page, for as long as
 * it is.
 *
 * Everything done here is recorded as that person, and the only other sign of
 * it is their name in a 12px line beside the avatar, which is exactly what an
 * ordinary session looks like too. A bar that cannot be dismissed is the point:
 * the confusion it prevents is an admin acting in good faith and leaving the
 * trail under a name that is not theirs.
 */
function ImpersonationBar() {
  const { auth, logout } = useAuth();
  const { t } = useLang();
  const { tl } = useTranslit();
  if (!auth?.impersonated) return null;
  return (
    <div
      className="flex items-center gap-2 px-4 md:px-6 py-1.5 text-[11px] leading-snug"
      style={{ background: "rgba(234,179,8,0.12)", borderTop: "1px solid rgba(234,179,8,0.25)", color: "#eab308" }}
      role="status"
    >
      <UserRoundCog size={13} className="flex-shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        {t("weblogin.impBanner").replace("{name}", tl(auth.full_name || "") || "")}
      </span>
      <button onClick={logout} className="flex-shrink-0 underline underline-offset-2 font-medium">
        {t("weblogin.impExit")}
      </button>
    </div>
  );
}

// `bare`: no sidebar — the app launcher («Ilovalar», pages/AppLauncher),
// where the tiles ARE the navigation and no app is open to list pages of.
// `backdrop`: a node painted behind the whole column — header included, over
// the base colour — the launcher's moving background; the header then turns to
// glass over it (`.hdr-on-backdrop`, index.css). It has to live here: inside
// the page it would sit in `.page-enter`, whose transform makes a `fixed` box
// the size of the content column instead of the screen.
// `sidebar` — a page's OWN menu, drawn inside the sidebar in place of (in an
// app) or above (in the register) its rows: `({ expanded, close }) => node`,
// `expanded` false on the desktop icon rail, `close` shuts the phone drawer.
// A row marks itself `aria-current="page"` to take the sliding pill
// («Mailing»'s folders, 2026-12-20).
export default function Layout({ children, title, subtitle, bare = false, backdrop = null, sidebar = null }) {
  const { t, lang } = useLang();
  const { auth } = useAuth();
  // Inside an app, the way back to the launcher sits beside the title — for
  // whoever has one (admins, top-managers: utils/apps.js LAUNCHER_ROLES).
  const showAppsButton = !bare && usesLauncher(auth?.role);
  const { pathname, search } = useLocation();
  useActivityPing(pathname); // heartbeat for the Users-Activity dashboard + the screens' heat
  const mainRef = useRef(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const phone = useIsMobile(768);

  // The page's own back (`BackButton` → `usePageBack`), drawn by HeaderBack in
  // the bar. The newest registration answers; none → the history alone.
  const [backs, setBacks] = useState([]);
  const addBack = useCallback((ref) => setBacks((b) => [...b.filter((x) => x !== ref), ref]), []);
  const removeBack = useCallback((ref) => setBacks((b) => b.filter((x) => x !== ref)), []);
  const backCtx = useMemo(() => ({ add: addBack, remove: removeBack }), [addBack, removeBack]);

  // The bar's title on a phone. A leader's screens are named for the job, as
  // their menu names them (components/layout/leaderPhoneNav.js — «Bugun» and
  // «Natijam» are two tabs of one page, so the TAB decides), and a page that
  // passes no title says its menu name rather than leave the bar blank
  // (/cell-concerns). From md up the page's own title, as before.
  const leaderPhone = useLeaderPhone();
  const leaderTab = useLeaderTab(search);
  let barTitle = title;
  if (leaderPhone) {
    const job = jobOfScreen(pathname, leaderTab);
    if (job) barTitle = shellText(lang).job[job];
  }
  if (phone && !barTitle) {
    const link = ALL_LINKS.find((l) => l.to === pathname);
    if (link) barTitle = t(linkKey(link, auth?.role));
  }
  // «Bugun» and «Natijam» share a path; each tab keeps its own scroll place.
  const scrollKey = leaderPhone && pathname === "/leaders" ? `${pathname}#${leaderTab}` : pathname;

  // Restore the remembered position. Page data arrives async (skeletons are
  // shorter than the real content), so retry each frame until the container
  // is tall enough to hold the target offset — giving up if the user scrolls
  // first, or clamping best-effort after 4s (content may have gotten shorter).
  useEffect(() => {
    const el = mainRef.current;
    const target = scrollMemory.get(scrollKey) || 0;
    if (!el || target <= 0) return undefined;
    let raf = 0;
    let done = false;
    const deadline = performance.now() + 4000;
    const stop = () => { done = true; cancelAnimationFrame(raf); };
    const attempt = () => {
      if (done) return;
      if (el.scrollHeight - el.clientHeight >= target || performance.now() > deadline) {
        el.scrollTop = target; // browser clamps if the page ended up shorter
        stop();
        return;
      }
      raf = requestAnimationFrame(attempt);
    };
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("touchstart", stop, { passive: true });
    attempt();
    return () => {
      stop();
      el.removeEventListener("wheel", stop);
      el.removeEventListener("touchstart", stop);
    };
  }, [scrollKey]);
  // Pinned by default on a real desktop viewport: the app arrived from a phone,
  // where a collapsed rail is right, but on a browser a permanently visible nav
  // is what makes the product legible — there is room for it and hiding it just
  // costs a click on every navigation. Still a remembered per-device choice.
  const [sidebarPinned, setSidebarPinned] = useState(() => {
    const saved = localStorage.getItem("sidebar_pinned");
    if (saved !== null) return saved === "true";
    return window.matchMedia?.("(min-width: 1024px)")?.matches ?? false;
  });

  function toggleSidebarPin() {
    setSidebarPinned(v => {
      const next = !v;
      localStorage.setItem("sidebar_pinned", String(next));
      return next;
    });
  }

  // LeaveGuardProvider: a page holding unsaved edits (useLeaveGuard) is asked
  // about before any link or the header search takes the reader elsewhere.
  return (
    <LeaveGuardProvider>
    <PageBackCtx.Provider value={backCtx}>
    <div className="flex h-screen" style={{ background: "var(--bg-base)", color: "var(--text-1)", overflow: "clip" }}>
      {!bare && (
        <Sidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          pinned={sidebarPinned}
          onTogglePin={toggleSidebarPin}
          content={sidebar}
        />
      )}

      {/* Offset matches sidebar width: 60px collapsed, 256px pinned. The side
          insets are 0 everywhere except a landscape Android phone, where the
          nav bar sits on one edge — padding the whole column keeps the header
          and the content clear of it together, so nothing shifts relative to
          anything else. */}
      {/* `relative isolate` only with a backdrop: its z-index -1 then paints
          over this column's (absent) background and under everything in it,
          never under the shell's base colour. */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${bare ? "" : sidebarPinned ? "md:ml-64" : "md:ml-[60px]"}${backdrop ? " relative isolate" : ""}`}
        // `--assistant-dock`: «Yordamchi»'s panel, docked on a wide screen,
        // takes the right edge — the column narrows rather than hide under it.
        style={{ paddingLeft: "var(--tg-safe-left, 0px)",
                 paddingRight: "calc(var(--tg-safe-right, 0px) + var(--assistant-dock, 0px))" }}
      >
        {backdrop}
        {/* Header */}
        <header
          className={`flex-shrink-0${backdrop ? " hdr-on-backdrop" : ""}`}
          style={backdrop
            ? { paddingTop: "var(--tg-safe-top, 0px)" }
            : { background: "var(--bg-base)", borderBottom: "1px solid var(--border)", paddingTop: "var(--tg-safe-top, 0px)" }}
        >
          {/* On a phone the bar's buttons are 44px targets, so its padding
              gives the height back: 6 + 44 + 6 is the 12 + 32 + 12 it was. */}
          <div
            className="flex items-center justify-between px-4 md:px-6 py-3 max-md:py-1.5 gap-3"
            style={IS_TDESKTOP ? { paddingRight: "150px" } : undefined}
          >
            {/* Left: hamburger + title */}
            <div className="flex items-center gap-3 min-w-0">
              {/* Phone only: a 44px target around the 36px chip it shows. */}
              {!bare && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label={t("menu.title")}
                  className="md:hidden w-11 h-11 -ml-1 grid place-items-center flex-shrink-0"
                >
                  <span className="w-9 h-9 grid place-items-center rounded-lg"
                    style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
                    <Menu size={17} />
                  </span>
                </button>
              )}
              {/* With no sidebar, the brand would be nowhere on the screen. */}
              {bare && <BrandLogo className="w-8 h-8 rounded-full object-cover flex-shrink-0" />}
              {/* On a phone a 44px target around the 36px chip, like ☰. */}
              {showAppsButton && (phone ? (
                <Link
                  to="/"
                  aria-label={t("apps.all")}
                  title={t("apps.all")}
                  className="w-11 h-11 -mx-1 grid place-items-center flex-shrink-0"
                >
                  <span className="hdr-apps w-9 h-9 grid place-items-center rounded-lg"
                    style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
                    <LayoutGrid size={17} />
                  </span>
                </Link>
              ) : (
                <Link
                  to="/"
                  aria-label={t("apps.all")}
                  title={t("apps.all")}
                  className="hdr-apps p-1.5 rounded-lg flex-shrink-0"
                  style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}
                >
                  <LayoutGrid size={16} />
                </Link>
              ))}
              {/* Back — on every page with somewhere to go back to, in every
                  opening (an installed app window has no other); inside
                  Telegram it is Telegram's own button instead. */}
              <HeaderBack entry={backs[backs.length - 1] ?? null} phone={phone} />
              {/* `subtitle`: a page may name WHAT is on screen once its own
                  heading has scrolled away (the appeal chat puts the case —
                  leader, task, day — here), the iOS large-title → bar-title
                  hand-off. Keyed, so a change fades in rather than jumping. */}
              {/* A phone's title may take a second line rather than end in
                  «…» — two lines fit inside the 44px row. */}
              <div key={`${barTitle}|${subtitle || ""}`} className="min-w-0 brk-in">
                <h1 className="text-sm md:text-base font-semibold md:truncate max-md:line-clamp-2 max-md:break-words leading-tight" style={{ color: "var(--text-1)" }}>
                  {barTitle}
                </h1>
                {subtitle && (
                  <p className="text-[11px] max-md:text-xs leading-tight truncate mt-0.5" style={{ color: "var(--text-3)" }}>
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {/* «Qidiruv» — pages, admin tabs, cells, brigadirs, leaders in one
                box (md and up; a phone's header is the title, the bell and the
                avatar, so there it sits at the top of the ☰ drawer). It takes
                the room between the title and the icons. */}
            {!phone && (
              <div className="flex flex-1 min-w-0 justify-center px-2">
                <GlobalSearch />
              </div>
            )}

            {/* Right: bell · language · theme · ghost(admin) · account. On a
                phone the 44px targets carry their own air, so no gap. */}
            <div className="flex items-center gap-2 max-md:gap-0 flex-shrink-0">
              {/* The Android app fetching a newer build — a ring, only while it
                  runs, leftmost so the bell and the avatar never move for it. */}
              <UpdateRing />
              {/* «Yordamchi» — the AI assistant's side panel (admins for now). */}
              <AssistantButton />
              {/* Notifications — standalone bell in the header */}
              <NotificationBell />

              {/* Language · theme · ghost — former Settings-modal controls.
                  md and up; a phone reaches them in the profile menu. */}
              <div className="hidden md:contents">
                <LangSwitcher />
                <ThemeButton />
              </div>
              <GhostButton />

              {/* User profile */}
              <UserProfile />
            </div>
          </div>

          {/* Only ever present in a tab an admin opened as somebody else. */}
          <ImpersonationBar />
        </header>
        {/* «Imtihon»: while the exam mode is on, nothing on these pages is real. */}
        <ExamBand />
        {/* No connection: the pages show what they loaded last, and this says so
            (utils/offlineCache.js, utils/connectivity.js). */}
        <OfflineBand />

        {/* Content viewport. Layout remounts on every route change, so the
            .page-enter wrapper replays its fade-up once per navigation — a
            light, instant-feeling swap in place of the old logo overlay. */}
        <div className="relative flex-1 min-h-0">
          <main
            ref={mainRef}
            onScroll={(e) => rememberScroll(scrollKey, e.currentTarget.scrollTop)}
            // `--main-pad` IS the padding, named once so a page's sticky
            // element can reach past it: a sticky box stops at the scroll
            // container's padding edge, which left the appeal chat's composer
            // floating 16px above the screen with the thread showing beneath.
            className="h-full overflow-y-auto overflow-x-hidden [--main-pad:1rem] md:[--main-pad:1.5rem] p-[var(--main-pad)]"
          >
            {/* The column is bounded and centred so that on a wide desktop
                monitor the content does not smear edge to edge — a table whose
                first and last column sit a head-turn apart is harder to read
                than the same table with margin either side. On phones and
                laptops the cap never binds, so nothing changes there. */}
            {/* The inset alone only guarantees the last row is not COVERED by the
                system bar — it would still end flush against it, which reads as
                broken and puts a 44px tap target a thumb-width from the Back
                button. One spacing step on top keeps the page ending where the
                app ends. */}
            <div className="page-enter mx-auto w-full"
              style={{ maxWidth: "var(--content-max)", paddingBottom: "calc(var(--tg-safe-bottom, 0px) + 1rem)" }}>
              {/* The innermost boundary, and the one that does the most work:
                  a table, chart or modal that throws costs the CONTENT column
                  and nothing else — the sidebar, the bell and the profile menu
                  stay up, so the user is never stranded on a dead-end screen
                  with a reload button as their only way out. */}
              <ScopedErrorBoundary inline>
                {children}
              </ScopedErrorBoundary>
            </div>
          </main>
        </div>
      </div>

      {/* Notices a newer build and offers a reload. Portals to body, so it sits
          outside the column regardless of where it is mounted. */}
      <UpdatePrompt />
      <ServerRestartNotice />
    </div>
    </PageBackCtx.Provider>
    </LeaveGuardProvider>
  );
}
