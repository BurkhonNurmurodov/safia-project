import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Star } from "lucide-react";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import Button from "../ui/Button";
import SegmentedToggle from "../ui/SegmentedToggle";
import { useToast } from "../ui/Toast";
import { useAT, fill } from "../assessment/assessmentUtil";
import GuideFeedbackModal, { FeedbackScore } from "./GuideFeedbackModal";

const MAX = 2000;
const STAR = "#F5B14C";
const KINDS = ["comment", "idea", "error"];
const PH = { comment: "phComment", idea: "phIdea", error: "phError" };

/**
 * A video lesson's feedback — the same form every guide ends with, under the
 * lesson's player (2026-12-21, the operator: «SAP bo'yicha har bir videoda
 * shunaqa rating va what about qismi bo'lishi kerak»): 1–5 stars, «Nima
 * haqida?» Fikr / Taklif / Xato, a note of up to 2,000 characters. Either is
 * enough; the stars replace the viewer's own, a note is one more remark
 * (`routers/education_guides.py`, `lesson_router`). The lesson's managers see
 * its score here and open every remark («Baholar va fikrlar»).
 */
export default function LessonFeedback({ lesson, canManage }) {
  const { t, lang } = useLang();
  const T = useAT();
  const qc = useQueryClient();
  const toast = useToast();
  const [rating, setRating] = useState(null);   // null = untouched: the saved one shows
  const [hover, setHover] = useState(0);
  const [kind, setKind] = useState("comment");
  const [text, setText] = useState("");
  const [empty, setEmpty] = useState(false);
  const [open, setOpen] = useState(false);
  const starsRef = useRef([]);

  const mine = useQuery({
    queryKey: ["lesson-feedback", "me", lesson.id],
    queryFn: () => api.get(`/api/education/lessons/${lesson.id}/feedback/me`).then((r) => r.data),
  });
  const summary = useQuery({
    queryKey: ["lesson-feedback", "summary"],
    queryFn: () => api.get("/api/education/lessons/feedback/summary").then((r) => r.data),
    staleTime: 0,   // a device-kept copy is re-read at once: someone may have rated since
    enabled: canManage,
  });
  const had = mine.data?.rating ?? null;
  const chosen = rating ?? had;
  const shown = hover || chosen || 0;
  const words = [1, 2, 3, 4, 5].map((n) => t(`education.fb.star${n}`));

  const send = useMutation({
    mutationFn: (body) => api.post(`/api/education/lessons/${lesson.id}/feedback`, body).then((r) => r.data),
    onSuccess: (data, body) => {
      qc.setQueryData(["lesson-feedback", "me", lesson.id], data);
      qc.invalidateQueries({ queryKey: ["lesson-feedback", "summary"] });
      qc.invalidateQueries({ queryKey: ["lesson-feedback", "detail", lesson.id] });
      setRating(null);
      if (body.text) setText("");
      toast.success(body.text ? t("education.fb.ok") : t("education.fb.okRate"));
    },
    onError: () => toast.error(t("education.fb.fail")),
  });

  const submit = (e) => {
    e.preventDefault();
    const note = text.trim();
    if (!chosen && !note) { setEmpty(true); return; }
    send.mutate({ rating: chosen ?? undefined, kind, text: note, lang });
  };
  const pick = (n) => { setRating(n); setEmpty(false); };
  const walk = (e, i) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + 5) % 5;
    pick(j + 1);
    starsRef.current[j]?.focus();
  };

  return (
    <section
      className="rounded-2xl px-4 py-4 sm:px-5"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
      aria-labelledby="lesson-fb-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="lesson-fb-title" className="text-[15px] font-semibold" style={{ color: "var(--text-1)" }}>
            {t("education.fb.title")}
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-3)" }}>{t("education.fb.lead")}</p>
        </div>
        {canManage && (
          <FeedbackScore score={summary.data?.lessons?.[String(lesson.id)] ?? (summary.data ? null : undefined)}
            lang={lang} T={T} onOpen={() => setOpen(true)} className="mt-1" />
        )}
      </div>

      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        <div className="flex flex-col items-center gap-1 text-center">
          <span id="lesson-fb-rate" className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-3)" }}>
            {t("education.fb.rate")}
          </span>
          <div role="radiogroup" aria-labelledby="lesson-fb-rate" className="flex gap-1"
               onPointerLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n, i) => (
              <button
                key={n}
                ref={(el) => { starsRef.current[i] = el; }}
                type="button"
                role="radio"
                aria-checked={chosen === n}
                aria-label={fill(t("education.fb.starAria"), { n, l: words[i] })}
                tabIndex={n === (chosen || 1) ? 0 : -1}
                onClick={() => pick(n)}
                onKeyDown={(e) => walk(e, i)}
                onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(n); }}
                className="flex h-11 w-11 items-center justify-center rounded-xl"
              >
                <Star size={30} strokeWidth={1.6} aria-hidden
                  style={{ color: n <= shown ? STAR : "var(--text-4)", fill: n <= shown ? STAR : "transparent",
                           transition: "fill 150ms, color 150ms" }} />
              </button>
            ))}
          </div>
          <span className="min-h-[20px] text-sm font-semibold" style={{ color: "var(--text-1)" }} aria-hidden>
            {shown ? words[shown - 1] : ""}
          </span>
          <p className="min-h-[18px] text-xs" style={{ color: "var(--text-3)" }}>
            {had ? fill(t("education.fb.had"), { n: had }) : ""}
          </p>
        </div>

        <div className="space-y-2 border-t pt-4" style={{ borderColor: "var(--border)" }}>
          <span id="lesson-fb-kind" className="block text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-3)" }}>
            {t("education.fb.kind")}
          </span>
          <SegmentedToggle
            value={kind}
            onChange={setKind}
            ariaLabel={t("education.fb.kind")}
            options={KINDS.map((k) => [k, t(`education.fb.${k}`)])}
          />
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value.slice(0, MAX)); setEmpty(false); }}
            maxLength={MAX}
            rows={4}
            aria-labelledby="lesson-fb-kind"
            placeholder={t(`education.fb.${PH[kind]}`)}
            className="block w-full resize-y rounded-xl px-3 py-2.5 text-sm max-md:text-base outline-none focus:border-[var(--brand)]"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)",
                     minHeight: 104 }}
          />
          <div className="flex justify-between gap-3 text-[11px]" style={{ color: "var(--text-3)" }}>
            <span>{t("education.fb.who")}</span>
            <span className="tabular-nums whitespace-nowrap" aria-hidden>{text.length} / {MAX}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" loading={send.isPending} className="max-sm:w-full max-sm:justify-center">
            <Send size={15} aria-hidden /> {t("education.fb.send")}
          </Button>
          <p className="min-h-[20px] text-xs font-medium" role="status" aria-live="polite"
             style={{ color: "var(--status-bad)" }}>
            {empty ? t("education.fb.empty") : ""}
          </p>
        </div>
      </form>

      {open && (
        <GuideFeedbackModal lessonId={lesson.id} title={lesson.title} lang={lang} T={T}
          onClose={() => setOpen(false)} />
      )}
      {toast.node}
    </section>
  );
}

