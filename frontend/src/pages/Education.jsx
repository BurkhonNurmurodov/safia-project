import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, GraduationCap, Archive, Tag, Globe } from "lucide-react";
import api from "../utils/api";
import { useLang } from "../context/LangContext";
import { usePersistentState } from "../hooks/usePersistentState";
import Layout from "../components/layout/Layout";
import Button from "../components/ui/Button";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { useToast } from "../components/ui/Toast";
import LessonCard from "../components/education/LessonCard";
import PublicLinkModal from "../components/education/PublicLinkModal";
import LessonWizard from "../components/education/LessonWizard";
import GuideFeedbackModal from "../components/education/GuideFeedbackModal";
import { useAT } from "../components/assessment/assessmentUtil";
import WatchReport from "../components/education/WatchReport";
import MaterialList, { useMaterialFilters, MaterialCardsSkeleton, MAT_ALL, MAT_DEPT_KEY } from "../components/education/MaterialList";
import { lessonLabels, normLabel } from "../utils/lessonLabels";

// The «Yorliqsiz» choice of the label filter: lessons nobody labelled. A
// leading space, because a stored label is trimmed (`normLabel`) and so can
// never be this value.
const NO_LABEL = " none";

/**
 * «Ta'lim» — the lesson grid.
 *
 * For a leader this is the whole page: the lessons addressed to them, newest
 * first, one tap from playing. An admin gets the same grid plus the publishing
 * controls, deliberately on the SAME surface rather than in the admin panel —
 * whoever publishes a lesson should be looking at exactly what the class sees.
 *
 * The managers' views: the lessons, the archive, «Hisobot» (who watched what)
 * and «Materiallar» — the files and links people prepare from, moved here from
 * «Nomzodlarni baholash» on 2026-12-07 (`components/education/MaterialList`).
 * A learner gets two: «Darslar» and «Materiallar», which they READ — open,
 * download, send to themselves (the operator the same day: «yes learners
 * should see»). Since 2026-12-10 «Materiallar» is the admins' and the
 * top-managers' (page key `education-materials`, opened to anybody else on the
 * Access tab or by a grant) — and, since 2026-12-22, anybody's a material was
 * shared with by name («Kimga ko'rinadi»): the server says who in
 * `can_materials`, and a reader without it has the lessons alone — no toggle.
 */
export default function Education() {
  const { t, lang } = useLang();
  const qc = useQueryClient();
  const toast = useToast();

  const [q, setQ] = usePersistentState("education_q", "");
  const [view, setView] = usePersistentState("education_view", "active");
  const [labelF, setLabelF] = usePersistentState("education_label", "");
  const [wizard, setWizard] = useState(null);   // null | {} | lesson
  // «Materiallar»'s side of the shared toolbar: its department and its add
  // dialog (the search text `q` is ONE for both tabs) — the page draws the
  // controls, `MaterialList` reads them.
  const [matDept, setMatDept] = usePersistentState(MAT_DEPT_KEY, MAT_ALL);
  const [addingMat, setAddingMat] = useState(false);
  const [publicLink, setPublicLink] = useState(false);
  const mat = useMaterialFilters(matDept, setMatDept);
  const [confirm, setConfirm] = useState(null); // the lesson pending archive

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["education-lessons"],
    queryFn: () => api.get("/api/education/lessons").then(r => r.data),
  });

  const canManage = !!data?.can_manage;
  // Each lesson's stars and the remarks waiting — its managers' (2026-12-21).
  const T = useAT();
  const [feedback, setFeedback] = useState(null);
  const scores = useQuery({
    queryKey: ["lesson-feedback", "summary"],
    queryFn: () => api.get("/api/education/lessons/feedback/summary").then((r) => r.data),
    staleTime: 0,   // a device-kept copy is re-read at once: someone may have rated since
    enabled: canManage,
  });
  // «Materiallar» — the server's own answer (`routers/education._sees_materials`),
  // the very rule its endpoints are guarded by.
  const canMaterials = !!data?.can_materials;
  const lessons = useMemo(() => data?.lessons || [], [data]);
  // A view a non-admin may not open cannot stand, and `usePersistentState`
  // remembers across sessions — so a stored «report» (or «archived») outliving
  // an admin grant would leave the page on a tab whose endpoint 403s, or on
  // one the learner's toggle does not offer. «materials» is whoever may open it.
  // While the answer is on its way a remembered «Materiallar» stays put (its
  // cards' skeleton), so the page does not flash the lessons first.
  const pending = !data && !isError;
  const tab = view === "materials" ? (canMaterials || pending ? "materials" : "active")
    : canManage ? view : "active";
  const isReport = tab === "report";
  const isMaterials = tab === "materials";
  // The two views that carry a table and a toolbar of their own, so the grid's
  // search, label filter and count step aside for them.
  const isGrid = !isReport && !isMaterials;

  // The lessons of the open tab, before the search and the label filter narrow
  // them. The archive view exists only for admins — a non-admin is never served
  // an archived lesson at all, so the toggle would filter an empty set.
  const inTab = useMemo(() => lessons.filter((l) =>
    !(canManage && (tab === "archived") !== !!l.archived)), [lessons, tab, canManage]);

  // Every label in use — the form offers them all, archived lessons' included,
  // so re-publishing an old subject reuses its spelling. The filter offers only
  // the labels of the open tab: a choice that would empty the grid is no choice.
  const allLabels = useMemo(() => lessonLabels(lessons), [lessons]);
  const tabLabels = useMemo(() => lessonLabels(inTab), [inTab]);
  const hasUnlabelled = inTab.some((l) => !normLabel(l.label));
  // A remembered pick the open tab no longer offers (its last lesson relabelled
  // or archived) is dropped rather than left emptying the grid with a chip
  // naming a label nothing carries.
  const labelSel = labelF === NO_LABEL
    ? (hasUnlabelled && tabLabels.length ? NO_LABEL : "")
    : (tabLabels.find((x) => x.toLowerCase() === String(labelF || "").toLowerCase()) || "");

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inTab.filter((l) => {
      const lab = normLabel(l.label);
      if (labelSel === NO_LABEL ? lab : (labelSel && lab.toLowerCase() !== labelSel.toLowerCase())) return false;
      if (!needle) return true;
      return `${l.title} ${lab} ${l.description_text || ""} ${l.author || ""}`
        .toLowerCase().includes(needle);
    });
  }, [inTab, q, labelSel]);

  // ONE FilterPanel section — the label. Present only once some lesson of the
  // open tab carries a label; before that it would offer nothing to pick.
  const sections = tabLabels.length ? [{
    key: "label",
    icon: Tag,
    label: t("education.label"),
    active: labelSel !== "",
    display: labelSel === NO_LABEL ? t("education.labelNone") : labelSel,
    onClear: () => setLabelF(""),
    render: ({ close } = {}) => (
      <PickFilter
        opts={[
          { value: "", label: t("education.labelAll") },
          ...tabLabels.map((x) => ({ value: x, label: x })),
          ...(hasUnlabelled ? [{ value: NO_LABEL, label: t("education.labelNone") }] : []),
        ]}
        value={labelSel}
        onChange={setLabelF}
        searchable={tabLabels.length > 8}
        close={close}
      />
    ),
  }] : [];

  const invalidate = () => qc.invalidateQueries({ queryKey: ["education-lessons"] });

  const save = useMutation({
    mutationFn: (body) => (wizard?.id
      ? api.put(`/api/education/lessons/${wizard.id}`, body)
      : api.post("/api/education/lessons", body)).then(r => r.data),
    onSuccess: (res) => {
      setWizard(null);
      invalidate();
      // The count is the point of the confirmation: publishing DMs people, and
      // the admin should be told how many rather than guessing from the tree.
      toast.success(res?.notified
        ? t("education.toast.published").replace("{n}", res.notified)
        : t("education.toast.saved"));
    },
  });

  const archive = useMutation({
    mutationFn: (l) => api.delete(`/api/education/lessons/${l.id}`).then(r => r.data),
    onSuccess: () => { setConfirm(null); invalidate(); toast.success(t("education.toast.archived")); },
  });

  const restore = useMutation({
    mutationFn: (l) => api.post(`/api/education/lessons/${l.id}/restore`).then(r => r.data),
    onSuccess: () => { invalidate(); toast.success(t("education.toast.restored")); },
  });

  const saveErr = save.isError
    ? (save.error?.response?.data?.detail === "bad_video_url"
        ? t("education.wizard.urlBad")
        : t("education.toast.saveFailed"))
    : null;

  return (
    <Layout title={t("nav.education")}>
      <div className="space-y-4">
        {/* Header. The primary action is the only filled button on the page.
            On a phone the bar already says «Ta'lim» and the line under it is a
            note: a viewer who manages nothing sees no header at all there, a
            manager keeps the button — «Yangi dars», or «Material qo'shish»
            while «Materiallar» is open. */}
        <div className={`flex flex-wrap items-center gap-3${canManage ? "" : " max-md:hidden"}`}>
          <div className="min-w-0 max-md:hidden">
            <h2 className="text-lg sm:text-xl font-bold leading-tight" style={{ color: "var(--text-1)" }}>
              {t("nav.education")}
            </h2>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--text-3)" }}>
              {canManage ? t("education.subtitleAdmin") : t("education.subtitle")}
            </p>
          </div>
          {canManage && (
            <Button variant="secondary" size="lg" icon={Globe} className="ml-auto" onClick={() => setPublicLink(true)}>{T.pubLink}</Button>
          )}
          {canManage && (
            <Button size="lg" onClick={() => (isMaterials ? setAddingMat(true) : setWizard({}))}>
              <Plus size={16} aria-hidden /> {isMaterials ? mat.addLabel : t("education.newLesson")}
            </Button>
          )}
        </div>

        {/* One toolbar row, 38px baseline, SHARED by the tabs (the operator,
            2026-12-07: «search button & label and search button & department
            should be one for both tabs»): ONE search box — its text stays
            when the tab changes and searches whichever list is open — and the
            filter in the same place, «Yorliq» on the lessons, «Bo'lim» on
            «Materiallar». Search is always
            inline — a filter that narrows what is on screen must never be
            behind a button. The view toggle is drawn for a manager and for
            whoever has a material to read; a reader with the lessons alone has nothing to switch.
            «Hisobot» carries its own toolbar. */}
        <div className="flex flex-wrap items-center gap-2">
          {!isReport && (
            <SearchInput
              value={q}
              onChange={setQ}
              placeholder={isMaterials ? mat.placeholder : t("education.search")}
              className="min-w-[200px] max-w-sm flex-1"
              inputClassName="text-sm pl-8 pr-7 py-2"
            />
          )}
          {isMaterials ? <FilterPanel key="materials" sections={[mat.section]} />
            : isGrid && sections.length > 0 && <FilterPanel key="lessons" sections={sections} />}
          {/* Drawn once the lessons' answer says who is reading — a manager
              would otherwise see the learner's two tabs grow into four. */}
          {(data || isError) && (canManage || canMaterials) && <SegmentedToggle
            asTabs
            value={tab}
            onChange={setView}
            options={canManage ? [
              { value: "active", label: t("education.view.active") },
              { value: "archived", label: t("education.view.archived") },
              { value: "report", label: t("education.view.report") },
              ...(canMaterials ? [{ value: "materials", label: t("education.view.materials") }] : []),
            ] : [
              { value: "active", label: t("education.view.lessons") },
              { value: "materials", label: t("education.view.materials") },
            ]}
          />}
          {isGrid && (
            <span className="ml-auto text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
              {t("education.countN").replace("{n}", shown.length)}
            </span>
          )}
        </div>

        {isReport ? (
          <WatchReport />
        ) : isMaterials ? (canMaterials ? (
          <MaterialList canManage={canManage} q={q} dept={matDept}
            adding={addingMat} onAdding={setAddingMat} />
        ) : <MaterialCardsSkeleton />
        ) : isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="rounded-2xl overflow-hidden"
                   style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SkeletonBlock className="aspect-video w-full rounded-none" />
                <div className="space-y-2 p-3">
                  <SkeletonBlock className="h-3.5 w-4/5" />
                  <SkeletonBlock className="h-3 w-2/5" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            icon={GraduationCap}
            title={t("education.error.title")}
            message={t("education.error.message")}
            showUploadLink={false}
            height="h-56"
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={view === "archived" ? Archive : GraduationCap}
            title={
              q ? t("education.empty.searchTitle")
                : view === "archived" ? t("education.empty.archivedTitle")
                : canManage ? t("education.empty.adminTitle")
                : t("education.empty.title")
            }
            message={
              q ? t("education.empty.searchMessage")
                : view === "archived" ? t("education.empty.archivedMessage")
                : canManage ? t("education.empty.adminMessage")
                : t("education.empty.message")
            }
            showUploadLink={false}
            height="h-56"
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {shown.map((l) => (
              <LessonCard
                key={l.id}
                lesson={l}
                canManage={canManage}
                score={scores.data ? (scores.data.lessons?.[String(l.id)] ?? null) : undefined}
                onFeedback={setFeedback}
                T={T}
                onEdit={(x) => setWizard(x)}
                onArchive={(x) => setConfirm(x)}
                onRestore={(x) => restore.mutate(x)}
              />
            ))}
          </div>
        )}

        {publicLink && <PublicLinkModal onClose={() => setPublicLink(false)} />}

        {feedback && (
          <GuideFeedbackModal lessonId={feedback.id} title={feedback.title} lang={lang} T={T}
            onClose={() => setFeedback(null)} />
        )}

        {canManage && (
          <LessonWizard
            open={!!wizard}
            lesson={wizard?.id ? wizard : null}
            labels={allLabels}
            onClose={() => { save.reset(); setWizard(null); }}
            onSubmit={(body) => save.mutate(body)}
            saving={save.isPending}
            error={saveErr}
          />
        )}

        {confirm && (
          <ConfirmDialog
            open
            tone="danger"
            icon={Archive}
            title={t("education.confirm.archiveTitle")}
            message={t("education.confirm.archiveMessage").replace("{title}", confirm.title)}
            confirmLabel={t("education.archive")}
            loading={archive.isPending}
            error={archive.isError ? t("education.toast.saveFailed") : null}
            onCancel={() => { archive.reset(); setConfirm(null); }}
            onConfirm={() => archive.mutate(confirm)}
          />
        )}

        {toast.node}
      </div>
    </Layout>
  );
}
