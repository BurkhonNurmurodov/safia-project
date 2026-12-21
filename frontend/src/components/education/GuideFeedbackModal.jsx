import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bug, Check, Languages, Lightbulb, MessageSquareText, RotateCcw, Star, Trash2 } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import ActionMenu from "../ui/ActionMenu";
import ConfirmDialog from "../ui/ConfirmDialog";
import EmptyState from "../ui/EmptyState";
import SegmentedToggle from "../ui/SegmentedToggle";
import ProfileAvatar from "../ui/ProfileAvatar";
import { RankRow } from "../ui/Meter";
import { SkeletonBlock } from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { Chip, errText, fill, fmtDateTime } from "../assessment/assessmentUtil";

// The stars' own ink — a rating is a figure, not a status, so never the
// traffic-light palette; the gold readers tapped at the end of the guide.
const STAR = "#F5B14C";

// A remark's kind as its chip names it — plain feedback, a suggestion, an error.
const KIND_ICON = { comment: MessageSquareText, idea: Lightbulb, error: Bug };
const KIND_LABEL = { comment: "fbComment", idea: "fbIdea", error: "fbError" };

/** `n` of 5 stars, filled up to the rounded figure. */
export function Stars({ n, size = 12, label }) {
  const full = Math.round(n || 0);
  return (
    <span className="inline-flex items-center gap-px" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} aria-hidden="true" strokeWidth={1.8}
          style={{ color: i <= full ? STAR : "var(--text-4)", fill: i <= full ? STAR : "transparent" }} />
      ))}
    </span>
  );
}

/** A score as the page prints it — one decimal, the reader's separator. */
export const fmtAvg = (v, lang) => (v == null ? "—"
  : Number(v).toLocaleString(lang === "en" ? "en-US" : "ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

/**
 * One guide's feedback, for the materials' managers (2026-12-21): its score
 * and how the stars fall, then every remark its readers wrote at the guide's
 * end — waiting ones first — each with its author, their own stars, the
 * language they read it in, and «Ko'rib chiqildi». Opened from the guide's
 * card in «Materiallar» (`routers/education_guides.py`).
 */
export default function GuideFeedbackModal({ slug, title, lang, onClose, T }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { tl } = useTranslit();
  const [tab, setTab] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [removeErr, setRemoveErr] = useState(null);

  const q = useQuery({
    queryKey: ["guide-feedback", "detail", slug],
    queryFn: () => api.get(`/api/education/guides/${slug}/feedback`).then((r) => r.data),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["guide-feedback"] });

  const notes = useMemo(() => q.data?.notes || [], [q.data]);
  const open = notes.filter((n) => !n.done_at).length;
  // Opens on what waits; on everything once nothing does.
  const view = tab ?? (open ? "open" : "all");
  const shown = notes.filter((n) => (view === "open" ? !n.done_at : view === "done" ? !!n.done_at : true));

  const mark = useMutation({
    mutationFn: ({ id, done }) => api.put(`/api/education/guides/feedback/notes/${id}`, { done }),
    onSuccess: refresh,
    onError: (e) => toast.error(errText(e, T)),
  });
  const remove = useMutation({
    mutationFn: (id) => api.delete(`/api/education/guides/feedback/notes/${id}`),
    onSuccess: () => { setRemoving(null); refresh(); },
    onError: (e) => setRemoveErr(errText(e, T)),
  });

  const d = q.data;
  const top = d ? Math.max(1, ...Object.values(d.dist)) : 1;

  return (
    <Modal onClose={onClose} title={T.fbTitle} subtitle={title} icon={MessageSquareText} maxWidth="max-w-2xl">
      {q.isLoading ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-36 w-full" />
          <SkeletonBlock className="h-24 w-full" />
          <SkeletonBlock className="h-24 w-full" />
        </div>
      ) : q.isError ? (
        <EmptyState tone="danger" title={T.fbLoadFail} message={errText(q.error, T)} showUploadLink={false}
          action={<Button variant="secondary" onClick={() => q.refetch()}>{T.retry}</Button>} />
      ) : (
        <>
          <section className={`grid gap-4 rounded-xl p-4 ${d.count ? "sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center" : ""}`}
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
            <div className="flex flex-col items-center gap-1 sm:min-w-[132px]">
              {d.count > 0 && (
                <span className="text-4xl font-bold tabular-nums leading-none" style={{ color: "var(--text-1)" }}>
                  {fmtAvg(d.avg, lang)}
                </span>
              )}
              <Stars n={d.avg} size={16} label={d.avg == null ? T.fbNoRating : fill(T.fbOutOf, { n: fmtAvg(d.avg, lang) })} />
              <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
                {d.count ? fill(T.fbRatings, { n: d.count }) : T.fbNoRating}
              </span>
            </div>
            {/* How the stars fall — only once somebody rated: five empty bars say
                nothing the «no ratings yet» beside them does not. */}
            {d.count > 0 && (
              <ul className="overflow-hidden rounded-lg [&>li:first-child>*]:border-t-0"
                style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                {["5", "4", "3", "2", "1"].map((s) => (
                  <RankRow key={s} label={`${s} ★`} value={(d.dist[s] / top) * 100} valueText={d.dist[s]} color={STAR} />
                ))}
              </ul>
            )}
          </section>

          {notes.length === 0 ? (
            <EmptyState icon={MessageSquareText} title={T.fbEmpty} message={T.fbEmptyMsg} showUploadLink={false} />
          ) : (
            <>
              <SegmentedToggle size="sm" value={view} onChange={setTab} options={[
                ["open", `${T.fbWaiting} · ${open}`],
                ["done", `${T.fbHandledTab} · ${notes.length - open}`],
                ["all", `${T.fbAll} · ${notes.length}`],
              ]} />
              {shown.length === 0 ? (
                <EmptyState icon={Check} title={T.fbNoneHere} message="" showUploadLink={false} height="h-28" />
              ) : (
                <ul className="space-y-2.5">
                  {shown.map((n) => {
                    const who = tl(n.author || "—");
                    return (
                      <li key={n.id} className="rounded-xl p-3"
                        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", opacity: n.done_at ? 0.82 : 1 }}>
                        <div className="flex items-start gap-2.5">
                          <ProfileAvatar name={who} colorKey={n.author} profileKey={n.author_key || undefined} size={32} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{who}</span>
                              {n.rating && <Stars n={n.rating} size={11} label={fill(T.fbOutOf, { n: n.rating })} />}
                              <span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{fmtDateTime(n.created_at)}</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              <Chip icon={KIND_ICON[n.kind] || MessageSquareText}>{T[KIND_LABEL[n.kind]] || T.fbComment}</Chip>
                              {n.lang && T.fbLangs[n.lang] && <Chip icon={Languages} title={T.fbLangTip}>{T.fbLangs[n.lang]}</Chip>}
                            </div>
                            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed" style={{ color: "var(--text-1)" }}>{n.text}</p>
                            {n.done_at ? (
                              <p className="mt-2 flex items-center gap-1 text-xs" style={{ color: "var(--text-3)" }}>
                                <Check size={13} aria-hidden="true" style={{ color: "var(--status-ok)" }} />
                                {fill(T.fbHandled, { who: tl(n.done_by || "—"), at: fmtDateTime(n.done_at) })}
                              </p>
                            ) : (
                              <Button className="mt-2.5" size="sm" variant="success" tint
                                loading={mark.isPending && mark.variables?.id === n.id}
                                onClick={() => mark.mutate({ id: n.id, done: true })}>
                                <Check size={14} aria-hidden="true" /> {T.fbMarkDone}
                              </Button>
                            )}
                          </div>
                          <ActionMenu label={fill(T.fbActions, { who })} items={[
                            n.done_at && { key: "reopen", label: T.fbReopen, icon: RotateCcw, onSelect: () => mark.mutate({ id: n.id, done: false }) },
                            { key: "delete", tone: "danger", label: T.deleteA, icon: Trash2, onSelect: () => { setRemoveErr(null); setRemoving(n); } },
                          ]} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </>
      )}
      <ConfirmDialog
        open={!!removing}
        tone="danger"
        title={T.fbDelQ}
        message={removing ? fill(T.fbDelMsg, { who: tl(removing.author || "—") }) : ""}
        confirmLabel={T.deleteA}
        cancelLabel={T.cancel}
        loading={remove.isPending}
        error={removeErr}
        onConfirm={() => remove.mutate(removing.id)}
        onCancel={() => setRemoving(null)}
      />
      {toast.node}
    </Modal>
  );
}
