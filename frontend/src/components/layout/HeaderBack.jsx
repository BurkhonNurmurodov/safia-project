import { useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useLang } from "../../context/LangContext";
import { useGuardedNavigate } from "../../hooks/useLeaveGuard";
import { telegramBackAvailable, useTelegramBack } from "../../hooks/useTelegramBack";

/**
 * The app bar's back — THE back of every page, in every way the platform is
 * opened: a browser tab, the website installed as its own app window (no
 * browser chrome, so no back at all but this one), the Android app, Telegram.
 *
 * Shown while a page of ours stands behind this one (React Router numbers its
 * entries: `history.state.idx` > 0), or while the page declares a back of its
 * own (`BackButton` → `usePageBack`), which also covers a page opened cold —
 * a bot button, a shared link — by going to its parent (`to`).
 *
 * Inside Telegram its own Back button (top of the mini app, and Android's back
 * gesture there) runs the same action and the bar draws nothing, so a phone
 * never shows two arrows; an old Telegram without that button gets this one.
 * A page holding unsaved edits asks first (`useGuardedNavigate`).
 *
 * `entry`: the page's registration (a ref to `{ to, label, onClick }`) or null.
 */
export default function HeaderBack({ entry, phone }) {
  const { t } = useLang();
  const navigate = useGuardedNavigate();
  useLocation(); // a new entry in the history re-reads `idx`
  const page = entry?.current ?? null;
  const show = Boolean(page) || (window.history.state?.idx ?? 0) > 0;

  // Read at the press, never at render: `idx` and the page's onClick are
  // whatever they are then. (useTelegramBack keeps the latest handler itself.)
  const act = () => {
    const p = entry?.current;
    if (p?.onClick) { p.onClick(); return; }
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(p?.to ?? "/", { replace: true });
  };

  useTelegramBack(show ? act : null);
  if (!show || telegramBackAvailable()) return null;

  const label = page?.label || t("common.back");
  const chip = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" };
  // The same chip as ☰ and the launcher beside it: a 44px target on a phone.
  return phone ? (
    <button type="button" onClick={act} aria-label={label} title={label}
      className="w-11 h-11 -mx-1 grid place-items-center flex-shrink-0">
      <span className="w-9 h-9 grid place-items-center rounded-lg" style={chip}>
        <ArrowLeft size={17} aria-hidden="true" />
      </span>
    </button>
  ) : (
    <button type="button" onClick={act} aria-label={label} title={label}
      className="p-1.5 rounded-lg flex-shrink-0 transition-colors hover:text-[var(--text-1)]" style={chip}>
      <ArrowLeft size={16} aria-hidden="true" />
    </button>
  );
}
