// «Nomzodlarni baholash» — the page's shared vocabulary: its words, the one
// look of a department / type chip, the verdict colours, and the one way a
// refusal from the server is put into words.
import { useCallback, useMemo } from "react";
import { BadgeCheck, Users, Factory, HardHat, Sparkles, BookOpen, Wrench, Ticket, Flag, UserCog } from "lucide-react";
import { useLang } from "../../context/LangContext";
import { TXT, fill } from "../../pages/assessmentText";
import ProfileAvatar from "../ui/ProfileAvatar";

export { fill };

export function useAT() {
  const { lang } = useLang();
  return useMemo(() => TXT[lang] || TXT.uz, [lang]);
}

/** A question's text — or its expected answer — in the reader's language
 *  (2026-12-08): its translation for that language when the bank holds one
 *  (`text_tr` / `answer_tr`), else the original as written. Never through
 *  `tx`: a question is authored prose, printed as written. */
export function useQTr() {
  const { lang } = useLang();
  return useCallback((text, tr) => (tr && tr[lang]) || text || "", [lang]);
}

// A department and a question type are CATEGORIES, not statuses: an icon and a
// word in a neutral chip. Colour on this page means a verdict and nothing else.
export const DEPT_ICON = { okk: BadgeCheck, hr: Users, production: Factory, tb: HardHat, kaizen: Sparkles };
export const TYPE_ICON = { theory: BookOpen, practical: Wrench };

// What a candidate is assessed FOR (2026-12-22) — the server's `POSITIONS`.
export const POSITIONS = ["leader", "supervisor"];
export const POSITION_ICON = { leader: Flag, supervisor: UserCog };

// The draw's blocks — which block a question's department belongs to.
export const BLOCK_OF = { kaizen: "kp", production: "kp", tb: "tb", hr: "hr", okk: "okk" };
export const BLOCK_ORDER = ["kp", "tb", "hr", "okk"];

// Verdict colours: the status palette's 700 shades, so a white label reads on
// both themes (the toggle's selected pill) — and the plain hexes for a mark.
export const VERDICT = {
  pass: { bg: "#15803d", fg: "#ffffff", ink: "var(--status-ok)", hex: "#22c55e" },
  fail: { bg: "#b91c1c", fg: "#ffffff", ink: "var(--status-bad)", hex: "#ef4444" },
};

export function Chip({ icon: Icon, children, title }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-[2px] text-[11px] font-medium whitespace-nowrap"
      style={{ background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border)" }}
    >
      {Icon && <Icon size={11} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function DeptChip({ dept, T }) {
  return <Chip icon={DEPT_ICON[dept]}>{T.dept[dept] || dept}</Chip>;
}

export function TypeChip({ type, T }) {
  return <Chip icon={TYPE_ICON[type]}>{T.type[type] || type}</Chip>;
}

/** «Lider» / «Brigadir» — the position this sitting is for, never the job the
 *  candidate holds today (that is `workPlace`). A category: the neutral chip. */
export function PositionChip({ position, T }) {
  if (!position) return null;
  return <Chip icon={POSITION_ICON[position]} title={T.positionHint}>{T.position[position] || position}</Chip>;
}

/** «Bilet №12» — the drawn set's number, like an exam ticket (2026-11-20).
 *  An identity, not a status: the neutral chip. Nothing while a sitting has
 *  no number yet (one opened mid-deploy, numbered at the next boot). */
export function TicketChip({ n, T }) {
  if (n == null) return null;
  return <Chip icon={Ticket} title={T.ticketTip}><span className="tabular-nums">{fill(T.ticket, { n })}</span></Chip>;
}

/** The candidate's face — their Verifix photo, the one «Xodim kartasi» shows
 *  (2026-11-20, the operator: «this table also should show the image of the
 *  candidate»). Shown to everybody who may open this page (`candidatePhotoUrl`)
 *  where the server says there is one (`photo`); initials otherwise, on the
 *  neutral surface the grading page's avatar uses. */
export function CandidateAvatar({ cand, size = 28, tl = (s) => s }) {
  return (
    <ProfileAvatar muted size={size} name={tl(cand?.full_name || "—")} colorKey={cand?.full_name || ""}
      className="flex-shrink-0" photoUrl={candidatePhotoUrl(cand, size)} />
  );
}

/**
 * Where a candidate's face is asked for: the assessment's OWN door, keyed by
 * the candidate, open to everybody who may open this page (2026-11-23) — a
 * judge without «Xodim kartasi» saw initials while it was the card's photo
 * door. Nothing is asked where the server says Verifix holds no photo.
 */
export const candidatePhotoUrl = (cand, size) => (
  cand?.id && cand?.employee_id && cand?.photo !== false
    ? `/api/assessment/candidates/${cand.id}/photo?size=${size > 48 ? 192 : 96}` : undefined);

/** A whole percent, «—» when there is nothing to divide. */
export const pct0 = (v) => (v == null ? "—" : `${Math.round(v)}%`);

export function fmtDate(iso) {
  if (!iso) return "—";
  const d = String(iso).slice(0, 10).split("-");
  return d.length === 3 ? `${d[2]}.${d[1]}.${d[0]}` : iso;
}

/** The server sends every instant on the PLANT's wall clock (Tashkent); it is
 *  printed as sent — never converted into the browser's own zone. */
export function fmtDateTime(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[3]}.${m[2]} ${m[4]}:${m[5]}` : "—";
}

/** The server's refusal, in the reader's words. `detail_raw` is where
 *  utils/api.js keeps a structured detail it flattened. */
export function errText(err, T) {
  const raw = err?.response?.data?.detail_raw ?? err?.response?.data?.detail;
  const d = raw && typeof raw === "object" ? raw : null;
  if (!err?.response) return T.err.network;
  if (d?.code === "seat_taken" && d.judge) return fill(T.err.seat_taken_by, { judge: d.judge });
  if (d?.code && T.err[d.code]) return T.err[d.code];
  if (typeof raw === "string" && raw.length < 160) return raw;
  return T.err.generic;
}

export const detailOf = (err) => {
  const raw = err?.response?.data?.detail_raw ?? err?.response?.data?.detail;
  return raw && typeof raw === "object" ? raw : null;
};

/** «Job · cell» of a worker or candidate — what tells two namesakes apart. The
 *  cell is its code (a cell is its CODE); the workshop name only where none. */
export const workPlace = (w) => [w?.job, w?.code || w?.unit].filter(Boolean).join(" · ");
