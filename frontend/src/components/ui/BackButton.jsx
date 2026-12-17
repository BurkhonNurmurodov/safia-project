import { ArrowLeft } from "lucide-react";
import { useLang } from "../../context/LangContext";
import { useTelegramBack } from "../../hooks/useTelegramBack";
import { useGoBack } from "../../hooks/useGoBack";
import { usePageBack } from "../../hooks/usePageBack";

/**
 * A page's back — declared where the page decides it, DRAWN IN THE APP BAR
 * (components/layout/HeaderBack.jsx), beside the title, in every way the app is
 * opened: a browser tab, the website installed as its own window (which has no
 * back of its own), the Android app; inside Telegram it is Telegram's own Back
 * button. Every page with a page of ours behind it already gets that back from
 * the history; a page renders this to add what the history cannot know:
 *
 *   to        where a page opened COLD goes (a bot button, a shared link, a
 *             reload): its parent list, or «/» where the route is open to every
 *             role. With this the back shows even with nothing behind it.
 *   label     what the back names (its tooltip and screen-reader name; default
 *             «Orqaga») — name the place when it always goes to one
 *   onClick   a back that is not «the page before» (a lesson → the lessons,
 *             a brigadir's day → the shift's board on that day)
 *
 * It renders nothing inside a Layout. Outside one (no app bar) it draws its own
 * «← Orqaga» and drives Telegram's Back itself.
 */
export default function BackButton({ to = "/", label, onClick, className = "" }) {
  const inLayout = usePageBack({ to, label, onClick });
  if (inLayout) return null;
  return <StandaloneBack to={to} label={label} onClick={onClick} className={className} />;
}

function StandaloneBack({ to, label, onClick, className }) {
  const { t } = useLang();
  const goBack = useGoBack(to);
  const act = onClick || goBack;
  useTelegramBack(act);
  return (
    <button
      type="button"
      onClick={act}
      className={`inline-flex items-center gap-1.5 -ml-1 px-1 min-h-[38px] max-md:min-h-[44px] rounded-lg text-sm font-medium transition-colors hover:text-[var(--text-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-ring)] ${className}`}
      style={{ color: "var(--text-2)" }}
    >
      <ArrowLeft size={16} aria-hidden="true" className="flex-shrink-0" />
      <span className="truncate">{label ?? t("common.back")}</span>
    </button>
  );
}
