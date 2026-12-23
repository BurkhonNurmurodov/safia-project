import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Lock, WifiOff } from "lucide-react";
import { useTelegramBack } from "../hooks/useTelegramBack";
import Layout from "../components/layout/Layout";
import ErrorScreen from "../components/ui/ErrorScreen";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { hasOpenDialog } from "../components/ui/dialogLayers";
import { useLang } from "../context/LangContext";
import { useTheme } from "../context/ThemeContext";
import useActivityPing from "../hooks/useActivityPing";
import { useGuideAccess } from "../hooks/useGuideAccess";
import { GUIDES, guideSlugOf } from "../guides";
import { withFeedback, FEEDBACK_MAX, FEEDBACK_KINDS } from "../guides/feedback";
import api from "../utils/api";
import { appPath, openExternal } from "../utils/openLink";
import { usePublicEducation } from "../hooks/usePublicEducation";

const LANGS = ["uz", "uz_cyrl", "ru", "en"];

/**
 * A «Ta'lim» guide — a whole designed handbook (guides/<slug>/) — as a page
 * of the app, opened from its «Materiallar» link (2026-12-09, the first being
 * «Mehnat muhofazasi va texnik xavfsizlik»).
 *
 * It opens FULL SCREEN at once (the operator, the same day: «link bosilganda
 * sahifa to'liq ekran ochilsin birdaniga»): no sidebar, no header — the guide
 * is the whole window, inside the safe areas. The way back is the guide's own
 * header's first button, Escape, and Telegram's Back button; it returns to
 * where the reader came from, or to «Ta'lim» when the guide was opened by a
 * link from outside.
 *
 * The guide keeps its own design and runs in a frame, its document handed
 * over as `srcdoc`: same-origin, so it reads the IMS's language and theme at
 * start, and the bundle carries it, so it opens alike in a browser, Telegram
 * and the Android app. ONE language and ONE theme: the IMS's. A change in the
 * IMS is posted into the guide; a pick on the guide's own switches is posted
 * back here and made the IMS's (`setLang` saves it to the profile too, as the
 * header's switch does).
 *
 * The guide's last section is its feedback form (`guides/feedback.js`,
 * 2026-12-21): the reader's stars and remarks are handed here and sent with
 * the reader's session — the frame never calls the API — and the answer goes
 * back in on the same message as the language (`fb`, `fbDone`).
 *
 * Who may open it is the server's answer (`useGuideAccess`, 2026-12-22): a
 * guide follows the audience of the materials that open it, so the route has
 * no page key of its own.
 *
 * `/talim/<code>/guide/<slug>` is the same screen with no sign-in (2026-12-23):
 * open while a public material opens the guide, with no feedback form and
 * nothing recorded.
 */
export default function EducationGuide() {
  const { slug, code } = useParams();   // `code` only on the public link
  const home = code ? `/talim/${code}` : "/education";
  const guide = Object.hasOwn(GUIDES, slug) ? GUIDES[slug] : null;
  const { t, lang, setLang } = useLang();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const { pathname, key } = useLocation();
  const frame = useRef(null);
  const [doc, setDoc] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const qc = useQueryClient();
  const signed = useGuideAccess(!code);
  const pub = usePublicEducation(code);
  const access = code ? {
    can: () => (pub.gone ? false : pub.data ? pub.data.materials.some((m) => m.url && guideSlugOf(appPath(m.url)) === slug) : null),
    failed: pub.isError, retry: pub.refetch,
  } : signed;
  const allowed = guide ? access.can(slug) : null;

  // What this reader already gave the guide — the form opens on their stars.
  const mine = useQuery({
    queryKey: ["guide-feedback-me", slug],
    queryFn: () => api.get(`/api/education/guides/${slug}/feedback/me`).then((r) => r.data),
    enabled: allowed === true && !code,
    staleTime: 60_000,
  });

  // Layout pings the activity register on every other page; this one draws
  // no Layout, so it pings itself.
  useActivityPing(pathname);

  useEffect(() => {
    if (!guide || allowed === false) return undefined;
    let live = true;
    guide.load()
      .then((m) => { if (live) setDoc(code ? m.default : withFeedback(m.default)); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [guide, allowed, attempt, code]);

  // Opened — once per guide, and only when it is really on screen: its card
  // tells the managers how many profiles did (2026-12-23).
  const opened = useRef(null);
  useEffect(() => {
    if (code || allowed !== true || doc == null || opened.current === slug) return;
    opened.current = slug;
    api.post(`/api/education/guides/seen/${slug}`)
      .then(() => qc.invalidateQueries({ queryKey: ["education-materials"] }))
      .catch(() => {});
  }, [code, allowed, doc, slug, qc]);

  // Back to the page the guide was opened from; a guide opened from outside
  // the app (the first entry of its history) goes to «Ta'lim».
  const close = useCallback(() => {
    if (key !== "default") navigate(-1);
    else navigate(home, { replace: true });
  }, [key, navigate, home]);

  // What the guide must show — read by the message handler at the moment a
  // message arrives, so it never answers with a language from a past render.
  const fb = mine.data ? { rating: mine.data.rating ?? null } : undefined;
  const now = useRef({ lang, theme, setLang, toggle, close, fb });
  useEffect(() => { now.current = { lang, theme, setLang, toggle, close, fb }; });
  const post = useCallback((extra) => frame.current?.contentWindow?.postMessage(
    { source: "ims", lang: now.current.lang, theme: now.current.theme, fb: now.current.fb, ...extra }, "*"), []);

  // The IMS → the guide, on every change of either (and of the reader's stars).
  useEffect(() => { post(); }, [post, lang, theme, doc, mine.data]);

  // The feedback form, sent from inside the guide. Its answer goes back with
  // the request's own id, so a reply to an earlier send is never read as this
  // one's.
  const sendFeedback = useCallback((f) => {
    const id = Number.isInteger(f.id) ? f.id : null;
    const rating = Number.isInteger(f.rating) && f.rating >= 1 && f.rating <= 5 ? f.rating : null;
    const text = typeof f.text === "string" ? f.text.slice(0, FEEDBACK_MAX) : "";
    const body = { rating, text, kind: FEEDBACK_KINDS.includes(f.kind) ? f.kind : FEEDBACK_KINDS[0], lang: LANGS.includes(f.lang) ? f.lang : undefined };
    api.post(`/api/education/guides/${slug}/feedback`, body)
      .then((r) => {
        now.current.fb = { rating: r.data?.rating ?? null };
        qc.setQueryData(["guide-feedback-me", slug], r.data);
        qc.invalidateQueries({ queryKey: ["guide-feedback"] });
        post({ fbDone: { id, ok: true } });
      })
      .catch(() => post({ fbDone: { id, ok: false } }));
  }, [slug, post, qc]);

  // The guide → the IMS: it is ready, a pick on its switches, a web link, back.
  useEffect(() => {
    const onMessage = (e) => {
      const m = e.data;
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (!m || m.source !== "safia-guide") return;
      if (m.ready) post();
      if (LANGS.includes(m.lang) && m.lang !== now.current.lang) now.current.setLang(m.lang);
      if ((m.theme === "light" || m.theme === "dark") && m.theme !== now.current.theme) now.current.toggle();
      if (typeof m.open === "string" && /^https?:\/\//i.test(m.open)) openExternal(m.open);
      if (m.close === true && !hasOpenDialog()) now.current.close();
      if (m.feedback && typeof m.feedback === "object") sendFeedback(m.feedback);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [post, sendFeedback]);

  // Escape while the focus is outside the frame (the guide answers its own)
  // — only while the guide is the screen, not on the 404 or a refusal.
  const unanswered = allowed == null && access.failed;
  const full = !!guide && !failed && !unanswered && allowed !== false;
  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && !hasOpenDialog()) now.current.close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  // Telegram's own Back button, at the top of a full-screen mini app — through
  // the one dispatcher every page shares (hooks/useTelegramBack.js).
  useTelegramBack(close);

  const Frame = code ? "main" : Layout;
  if (!guide) {
    return (
      <Frame title={t("nav.education")}>
        <ErrorScreen
          inline
          tone="neutral"
          code="404"
          icon={BookOpen}
          title={t("education.guide.gone")}
          message={t("education.guide.goneMsg")}
          action={{ label: t("education.backToList"), onClick: () => navigate(home) }}
        />
      </Frame>
    );
  }

  const title = guide.title[lang] || guide.title.uz;
  if (allowed === false) {
    return (
      <Frame title={title}>
        <ErrorScreen
          inline
          tone="neutral"
          code="403"
          icon={Lock}
          title={t("education.guide.closed")}
          message={t("education.guide.closedMsg")}
          action={{ label: t("education.backToList"), onClick: () => navigate(home) }}
        />
      </Frame>
    );
  }
  if (failed || unanswered) {
    return (
      <Frame title={title}>
        <ErrorScreen
          inline
          tone="warning"
          icon={WifiOff}
          title={t("education.guide.failed")}
          message={t("education.guide.failedMsg")}
          action={{ label: t("common.retry"), onClick: () => { if (unanswered) access.retry(); setFailed(false); setAttempt((n) => n + 1); } }}
          secondary={{ label: t("education.backToList"), onClick: () => navigate(home) }}
        />
      </Frame>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex"
      // The guide's own ground, so nothing flashes before it paints — and
      // under Telegram's buttons and a phone's home bar, where it never draws.
      style={{
        background: theme === "light" ? "#FAF8F5" : "#0D1330",
        paddingTop: "var(--tg-safe-top, 0px)",
        paddingBottom: "var(--tg-safe-bottom, 0px)",
        paddingLeft: "var(--tg-safe-left, 0px)",
        paddingRight: "var(--tg-safe-right, 0px)",
      }}
    >
      {doc == null || !allowed ? (
        <SkeletonBlock className="h-full w-full" style={{ borderRadius: 0 }} />
      ) : (
        <iframe
          ref={frame}
          srcDoc={doc}
          title={title}
          onLoad={() => post()}
          className="block h-full w-full border-0"
          style={{ background: "transparent" }}
        />
      )}
    </div>
  );
}
