import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BookOpen, WifiOff } from "lucide-react";
import Layout from "../components/layout/Layout";
import ErrorScreen from "../components/ui/ErrorScreen";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useLang } from "../context/LangContext";
import { useTheme } from "../context/ThemeContext";
import { GUIDES } from "../guides";
import { openExternal } from "../utils/openLink";

const LANGS = ["uz", "uz_cyrl", "ru", "en"];

/**
 * A «Ta'lim» guide — a whole designed handbook (guides/<slug>/) — as a page
 * of the app, opened from its «Materiallar» link (2026-12-09, the first being
 * «Mehnat muhofazasi va texnik xavfsizlik»).
 *
 * The guide keeps its own design and runs in a frame filling the content
 * column (`Layout fill`), its document handed over as `srcdoc`: same-origin,
 * so it reads the IMS's language and theme at start, and the bundle carries
 * it, so it opens alike in a browser, Telegram and the Android app. ONE
 * language and ONE theme: the IMS's. A change in the IMS is posted into the
 * guide; a pick on the guide's own switches is posted back here and made the
 * IMS's (`setLang` saves it to the profile too, as the header's switch does).
 */
export default function EducationGuide() {
  const { slug } = useParams();
  const guide = Object.hasOwn(GUIDES, slug) ? GUIDES[slug] : null;
  const { t, lang, setLang } = useLang();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const frame = useRef(null);
  const [doc, setDoc] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!guide) return undefined;
    let live = true;
    guide.load()
      .then((m) => { if (live) setDoc(m.default); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [guide, attempt]);

  // What the guide must show — read by the message handler at the moment a
  // message arrives, so it never answers with a language from a past render.
  const now = useRef({ lang, theme, setLang, toggle });
  useEffect(() => { now.current = { lang, theme, setLang, toggle }; });
  const post = useCallback(() => frame.current?.contentWindow?.postMessage(
    { source: "ims", lang: now.current.lang, theme: now.current.theme }, "*"), []);

  // The IMS → the guide, on every change of either.
  useEffect(() => { post(); }, [post, lang, theme, doc]);

  // The guide → the IMS: it is ready, a pick on its switches, a web link.
  useEffect(() => {
    const onMessage = (e) => {
      const m = e.data;
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (!m || m.source !== "safia-guide") return;
      if (m.ready) post();
      if (LANGS.includes(m.lang) && m.lang !== now.current.lang) now.current.setLang(m.lang);
      if ((m.theme === "light" || m.theme === "dark") && m.theme !== now.current.theme) now.current.toggle();
      if (typeof m.open === "string" && /^https?:\/\//i.test(m.open)) openExternal(m.open);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [post]);

  if (!guide) {
    return (
      <Layout title={t("nav.education")}>
        <ErrorScreen
          inline
          tone="neutral"
          code="404"
          icon={BookOpen}
          title={t("education.guide.gone")}
          message={t("education.guide.goneMsg")}
          action={{ label: t("education.backToList"), onClick: () => navigate("/education") }}
        />
      </Layout>
    );
  }

  const title = guide.title[lang] || guide.title.uz;
  if (failed) {
    return (
      <Layout title={title}>
        <ErrorScreen
          inline
          tone="warning"
          icon={WifiOff}
          title={t("education.guide.failed")}
          message={t("education.guide.failedMsg")}
          action={{ label: t("common.retry"), onClick: () => { setFailed(false); setAttempt((n) => n + 1); } }}
          secondary={{ label: t("education.backToList"), onClick: () => navigate("/education") }}
        />
      </Layout>
    );
  }

  return (
    <Layout title={title} fill>
      {doc == null ? (
        <SkeletonBlock className="h-full w-full" style={{ borderRadius: 0 }} />
      ) : (
        <iframe
          ref={frame}
          srcDoc={doc}
          title={title}
          onLoad={post}
          className="block h-full w-full border-0"
          // The guide's own ground, so nothing flashes before it paints.
          style={{ background: theme === "light" ? "#FFFFFF" : "#0D1330" }}
        />
      )}
    </Layout>
  );
}
