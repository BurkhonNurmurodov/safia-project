import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, Download, ExternalLink, GraduationCap, Layers, Link2, Moon, Sun, WifiOff } from "lucide-react";
import api from "../utils/api";
import { useLang } from "../context/LangContext";
import { useTheme } from "../context/ThemeContext";
import { usePublicEducation } from "../hooks/usePublicEducation";
import { guideSlugOf, guideThumb } from "../guides";
import { appPath } from "../utils/openLink";
import { useAT, Chip, DeptChip } from "../components/assessment/assessmentUtil";
import BrandLogo from "../components/ui/BrandLogo";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import ErrorScreen from "../components/ui/ErrorScreen";
import FileIcon, { humanSize } from "../components/ui/FileIcon";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { SkeletonBlock } from "../components/ui/Skeleton";
import LessonLabel from "../components/education/LessonLabel";
import VideoEmbed, { LessonPoster, PlayBadge, PROVIDER_META } from "../components/education/VideoEmbed";

const LANGS = [["uz", "UZ"], ["uz_cyrl", "ЎЗ"], ["ru", "RU"], ["en", "EN"]];
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3";

function Shell({ children }) {
  const { t, lang, setLang } = useLang();
  const { theme, toggle } = useTheme();
  // The code in the address is the key: a search engine must not list it.
  useEffect(() => {
    const m = document.createElement("meta");
    m.name = "robots";
    m.content = "noindex, nofollow";
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
  return (
    <div className="min-h-screen" style={{ paddingTop: "var(--tg-safe-top, 0px)", paddingBottom: "var(--tg-safe-bottom, 0px)" }}>
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-4">
        <header className="flex items-center gap-2.5">
          <BrandLogo className="h-9 w-9 rounded-lg" />
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold" style={{ color: "var(--text-1)" }}>{t("nav.education")}</h1>
          <SegmentedToggle size="sm" value={lang} onChange={setLang} options={LANGS} ariaLabel={t("filter.language")} />
          <Button variant="secondary" size="md" icon={theme === "dark" ? Sun : Moon} onClick={toggle} aria-label={t(theme === "dark" ? "theme.light" : "theme.dark")} />
        </header>
        {children}
      </div>
    </div>
  );
}

function DeptMark({ dept, T }) {
  return dept === "general" ? <Chip icon={Layers}>{T.matGeneral}</Chip> : <DeptChip dept={dept} T={T} />;
}

/** A picture card — a guide or a lesson — whole a link. */
function PictureCard({ to, thumb, provider, title, mark, play, children }) {
  return (
    <article className="edu-card group relative flex flex-col rounded-2xl transition-shadow" style={card}>
      <div className="relative aspect-video w-full overflow-hidden rounded-t-2xl" style={{ background: "var(--bg-inner)" }}>
        <LessonPoster thumb={thumb} provider={provider} title={title} />
        {play && <PlayBadge />}
        {mark && (
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium"
            style={{ background: "rgba(0,0,0,0.62)", color: "#fff" }}>{mark}</span>
        )}
      </div>
      <div className="flex flex-1 flex-col items-start gap-1.5 p-3">
        {children}
        <h2 className="edu-clamp-2 text-sm font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{title}</h2>
      </div>
      <Link to={to} className="edu-stretch" title={title}><span className="sr-only">{title}</span></Link>
    </article>
  );
}

/** A file (downloads) or a web link (opens): one row, whole a link. */
function FileRow({ m, href, T }) {
  const Icon = m.url ? ExternalLink : Download;
  return (
    <li>
      <a href={href} {...(m.url ? { target: "_blank", rel: "noopener noreferrer" } : { download: m.name })}
        className="edu-card flex items-center gap-3 rounded-xl p-3" style={card}>
        <FileIcon name={m.name} link={!!m.url} />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block break-words text-sm font-semibold" style={{ color: "var(--text-1)" }}>{m.title}</span>
          {m.note && <span className="block whitespace-pre-line break-words text-xs" style={{ color: "var(--text-2)" }}>{m.note}</span>}
          <span className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--text-3)" }}>
            <DeptMark dept={m.department} T={T} />
            {m.url ? m.name : m.size ? humanSize(m.size) : null}
          </span>
        </span>
        <Icon size={18} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden="true" />
      </a>
    </li>
  );
}

function Lesson({ lesson, base, home }) {
  const { t } = useLang();
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <Link to={home} className="inline-flex min-h-[38px] items-center gap-1.5 text-sm" style={{ color: "var(--text-2)" }}>
        <ArrowLeft size={16} aria-hidden="true" /> {t("education.backToList")}
      </Link>
      <VideoEmbed lesson={{ ...lesson, media_url: `${base}/media/${lesson.id}` }} title={lesson.title} />
      {/* An iframe that will not play cannot say so (EducationLesson); never for Loom. */}
      {lesson.provider !== "loom" && (
        <a href={lesson.watch} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs underline underline-offset-2" style={{ color: "var(--text-3)" }}>
          {t("education.player.openIn").replace("{provider}", PROVIDER_META[lesson.provider]?.label || "")}
          <ExternalLink size={11} aria-hidden="true" />
        </a>
      )}
      <LessonLabel label={lesson.label} />
      <h2 className="text-xl font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{lesson.title}</h2>
      {lesson.description_html && (
        /* cleaned by the server (`education._clean_description`) */
        <div className="tg-msg edu-desc rounded-2xl px-4 py-3" style={card}
          dangerouslySetInnerHTML={{ __html: lesson.description_html }} />
      )}
    </main>
  );
}

/**
 * «Ta'lim» by its public link — `/talim/<code>`, no sign-in, no app around it
 * (2026-12-23): workers with no profile prepare for their exam here. Every
 * material and every live lesson; read only, nothing measured. Its guides open
 * at `/talim/<code>/guide/<slug>` (EducationGuide). docs/education.md.
 */
export default function PublicEducation() {
  const { code, id } = useParams();
  const { t, lang } = useLang();
  const { theme } = useTheme();
  const T = useAT();
  const { base, data, gone, isError, refetch } = usePublicEducation(code);
  const [tab, setTab] = useState("materials");
  const [q, setQ] = useState("");
  const home = `/talim/${code}`;

  const { guides, files, lessons } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const has = (...parts) => !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);
    const mats = (data?.materials || []).filter((m) => has(m.title, m.note, m.name))
      .map((m) => ({ ...m, slug: m.url ? guideSlugOf(appPath(m.url)) : null }));
    return {
      guides: mats.filter((m) => m.slug), files: mats.filter((m) => !m.slug),
      lessons: (data?.lessons || []).filter((l) => has(l.title, l.label)),
    };
  }, [data, q]);

  if (gone) {
    return <Shell><ErrorScreen inline tone="neutral" code="404" icon={Link2} title={T.pubGone} message={T.pubGoneMsg} /></Shell>;
  }
  if (isError) {
    return (
      <Shell>
        <ErrorScreen inline tone="warning" icon={WifiOff} title={t("education.error.title")}
          action={{ label: t("common.retry"), onClick: () => refetch() }} />
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell>
        <div className={GRID}>{[0, 1, 2, 3, 4, 5].map((i) => <SkeletonBlock key={i} className="aspect-video w-full rounded-2xl" />)}</div>
      </Shell>
    );
  }
  if (id) {
    const lesson = data.lessons.find((l) => String(l.id) === id);
    return (
      <Shell>
        {lesson ? <Lesson key={lesson.id} lesson={lesson} base={base} home={home} />
          : <ErrorScreen inline tone="neutral" code="404" icon={GraduationCap} title={t("education.gone.title")}
              action={{ label: t("education.backToList"), href: home }} />}
      </Shell>
    );
  }

  const empty = tab === "materials" ? !guides.length && !files.length : !lessons.length;
  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedToggle asTabs value={tab} onChange={setTab}
          options={[["materials", t("education.view.materials")], ["lessons", t("education.view.lessons")]]} />
        <SearchInput value={q} onChange={setQ} placeholder={tab === "materials" ? T.matSearch : t("education.search")}
          className="min-w-[200px] max-w-sm flex-1" />
      </div>
      <main className="space-y-4">
        {empty && <EmptyState icon={GraduationCap} title={q ? t("education.empty.searchTitle") : t("education.empty.title")}
          showUploadLink={false} height="h-56" />}
        {tab === "materials" ? (
          <>
            {guides.length > 0 && (
              <div className={GRID}>
                {guides.map((m) => (
                  <PictureCard key={m.id} to={`${home}/guide/${m.slug}`} thumb={guideThumb(m.slug, lang, theme)} title={m.title}
                    mark={<><BookOpen size={11} aria-hidden="true" /> {T.matGuide}</>}>
                    <DeptMark dept={m.department} T={T} />
                  </PictureCard>
                ))}
              </div>
            )}
            {files.length > 0 && (
              <ul className="space-y-2">
                {files.map((m) => (
                  <FileRow key={m.id} m={m} T={T} href={m.url || `${api.defaults.baseURL || ""}${base}/materials/${m.id}/file`} />
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className={GRID}>
            {lessons.map((l) => (
              <PictureCard key={l.id} to={`${home}/lesson/${l.id}`} thumb={l.thumb} provider={l.provider} title={l.title} play
                mark={PROVIDER_META[l.provider]?.label}>
                <LessonLabel label={l.label} />
              </PictureCard>
            ))}
          </div>
        )}
      </main>
    </Shell>
  );
}
