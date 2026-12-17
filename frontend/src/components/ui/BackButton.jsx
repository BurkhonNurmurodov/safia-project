import { ArrowLeft } from "lucide-react";
import { useLang } from "../../context/LangContext";
import { useTelegramBack } from "../../hooks/useTelegramBack";
import { useGoBack } from "../../hooks/useGoBack";

/**
 * THE way back from a page opened by drilling in — a cell, a person, an SKU, a
 * task, a report, a record. «← Orqaga» at the top of the content, and the same
 * action on Telegram's own Back button while the page is open
 * (`useTelegramBack`), so the corner that otherwise reads «Close» — and closes
 * the whole app — goes back instead.
 *
 *   to        the parent page for a cold open (default «/», the home page)
 *   label     the button's words (default «Orqaga»); name the place when it is
 *             one place («Ro'yxatga qaytish»)
 *   onClick   a back of the page's own (a step inside the page); replaces the
 *             navigation, Telegram's button included
 *   telegram  false: the on-page button only — for a second copy on one page
 *             (each copy registering is harmless, but one is enough)
 *
 * A menu page (one the sidebar lists) has no back: the menu IS the way out.
 * 38px tall (the toolbar baseline), 44px on a phone.
 */
export default function BackButton({ to = "/", label, onClick, telegram = true, className = "" }) {
  const { t } = useLang();
  const goBack = useGoBack(to);
  const act = onClick || goBack;
  useTelegramBack(telegram ? act : null);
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
