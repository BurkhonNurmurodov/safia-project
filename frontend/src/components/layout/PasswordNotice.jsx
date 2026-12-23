import { useState } from "react";
import { Ban, Check, Send, ShieldAlert } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import SegmentedToggle from "../ui/SegmentedToggle";
import { useLang } from "../../context/LangContext";
import { inTelegram } from "../../utils/session";

/**
 * The one-time notice about the 7 Dec 2026 password change (docs/web-clients.md,
 * «Every password generated»). The operator: «Show this message on everyone's
 * screen only the first time when they open the website or the mobile app. Only
 * once and close only after they press I read and understood button.»
 *
 * - Browser and Android app only: a Telegram mini app signs in without a
 *   password, so nothing here concerns it (`inTelegram()`).
 * - Once per DEVICE: the press is kept in this browser's storage under `KEY`
 *   and never sent anywhere. Clearing the site's data shows it again.
 * - No ✕, no backdrop, no Escape: «O'qidim va tushundim» is the only way out.
 * - From 15:00 Tashkent on 7 Dec — the copy is written in the past tense.
 * - Mounted above the routes, so the sign-in screen people land on after being
 *   signed out shows it first. Its own language switch, because it covers the
 *   sign-in screen's.
 *
 * Concept: what to do NOW first (the new password is in the bot), the new
 * rules second, and every button the rules name drawn the way the reader
 * will meet it — a site control as a key, a bot button with its own ✓ / ⊘.
 */
const KEY = "safia.notice.passwords-2026-12-07";
const FROM = Date.parse("2026-12-07T15:00:00+05:00");

const LANGS = [
  { value: "uz", label: "UZ" },
  { value: "uz_cyrl", label: "ЎЗ" },
  { value: "ru", label: "RU" },
  { value: "en", label: "EN" },
];

function acknowledged() {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

function shouldShow() {
  if (typeof window === "undefined") return false;
  if (inTelegram()) return false;
  if (window.location.pathname.startsWith("/talim/")) return false;   // read with no sign-in
  if (Date.now() < FROM) return false;
  return !acknowledged();
}

// A control on the site, named as it is labelled there.
function SiteKey({ children }) {
  return (
    <span
      className="inline-flex items-center rounded-md px-1.5 text-[13px] leading-[22px] font-medium whitespace-nowrap"
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}
    >
      {children}
    </span>
  );
}

// A button in the Telegram bot: its ✅ / 🚫 drawn as an icon.
function BotKey({ yes, children }) {
  const Icon = yes ? Check : Ban;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-1.5 text-[13px] leading-[22px] font-medium whitespace-nowrap"
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}
    >
      <Icon size={13} strokeWidth={2.5} style={{ color: yes ? "#22c55e" : "#ef4444" }} aria-hidden />
      {children}
    </span>
  );
}

// "[[s|Label]]" = a site control, "[[y|…]]" / "[[n|…]]" = the bot's yes / no.
function Rich({ text }) {
  const parts = String(text || "").split(/(\[\[[syn]\|[^\]]+\]\])/g);
  return parts.map((p, i) => {
    const m = /^\[\[([syn])\|([^\]]+)\]\]$/.exec(p);
    if (!m) return p;
    if (m[1] === "s") return <SiteKey key={i}>{m[2]}</SiteKey>;
    return <BotKey key={i} yes={m[1] === "y"}>{m[2]}</BotKey>;
  });
}

export default function PasswordNotice() {
  const { t, lang, setLang } = useLang();
  const [open, setOpen] = useState(shouldShow);
  if (!open) return null;

  const done = () => {
    try {
      localStorage.setItem(KEY, new Date().toISOString());
    } catch {
      /* private mode: closed for this visit only */
    }
    setOpen(false);
  };

  const rules = [1, 2, 3, 4];

  return (
    <Modal
      open
      title={t("pwnotice.title")}
      subtitle={t("pwnotice.subtitle")}
      dismissable={false}
      maxWidth="max-w-xl"
      zIndex={120}
      bodyClassName="px-5 py-5 space-y-6"
      footer={
        <div className="flex w-full items-center justify-between gap-3 max-sm:flex-col-reverse max-sm:items-stretch">
          <SegmentedToggle value={lang} onChange={setLang} options={LANGS} className="max-sm:self-center" />
          <Button size="lg" onClick={done} className="max-sm:w-full">
            {t("pwnotice.ok")}
          </Button>
        </div>
      }
    >
      {/* What to do now — the one thing the reader came back to. */}
      <section className="flex gap-3.5">
        <span
          className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: "rgba(200,151,63,0.14)", color: "var(--brand-text)" }}
          aria-hidden
        >
          <Send size={18} />
        </span>
        <div className="min-w-0 space-y-1.5">
          <h3 className="text-[15px] font-semibold leading-snug" style={{ color: "var(--text-1)" }}>
            {t("pwnotice.heroTitle")}
          </h3>
          <p className="text-sm leading-6" style={{ color: "var(--text-2)" }}>
            {t("pwnotice.heroBody")}
          </p>
          <p className="text-[13px] leading-5" style={{ color: "var(--text-3)" }}>
            {t("pwnotice.heroNote")}
          </p>
        </div>
      </section>

      {/* The rules from now on. */}
      <section className="space-y-3">
        <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-1)" }}>
          {t("pwnotice.rulesTitle")}
        </h3>
        <ol className="space-y-3.5">
          {rules.map((n) => (
            <li key={n} className="flex gap-3">
              <span
                className="shrink-0 mt-px w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold tabular-nums"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}
                aria-hidden
              >
                {n}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium leading-6" style={{ color: "var(--text-1)" }}>
                  {t(`pwnotice.r${n}t`)}
                </div>
                <p className="text-sm leading-7" style={{ color: "var(--text-2)" }}>
                  <Rich text={t(`pwnotice.r${n}`)} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* The one warning, last — it is what the reader should leave with. */}
      <section
        className="flex items-center gap-3 rounded-xl px-3.5 py-3"
        style={{ background: "var(--bg-inner)" }}
      >
        <ShieldAlert size={18} className="shrink-0" style={{ color: "#eab308" }} aria-hidden />
        <p className="text-sm font-medium leading-5" style={{ color: "var(--text-1)" }}>
          {t("pwnotice.never")}
        </p>
      </section>
    </Modal>
  );
}
