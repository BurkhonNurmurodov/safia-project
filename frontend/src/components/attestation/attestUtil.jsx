import { Check, X, Minus, CircleDashed, BookOpen } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { guidePath } from "../../guides";
import { useGuideAccess } from "../../hooks/useGuideAccess";

// learn's seven sections, in the order the page prints them.
export const SECTIONS = ["kaizen", "food_safety", "labour_safety", "corporate_culture", "sap", "management", "work_standard"];
export const LEVELS = ["1_month", "6_months", "1_2_years", "leader", "brigadir"];
export const POSITIONS = ["konditer", "lider", "brigadir"];

// The «Ta'lim» guide a failed section's person studies from — the handbooks
// that teach what the section tests. SAP and management have no guide yet.
export const GUIDES = {
  kaizen: "kundalik-kaizen",
  food_safety: "sifat-va-oziq-ovqat-xavfsizligi",
  labour_safety: "mehnat-muhofazasi",
  corporate_culture: "hr-jamoa-va-kommunikatsiya",
  work_standard: "yacheyka-tashkil-qilish",
};

export const STATE_INK = {
  pass: "var(--status-ok)", fail: "var(--status-bad)", none: "var(--text-4)", open: "var(--text-3)",
};
export const STATE_FILL = { pass: "#22c55e", fail: "#ef4444", none: "#94a3b8", open: "#94a3b8" };

export const pctText = (v) => (v == null ? "—" : `${Math.round(v)} %`);
export const share = (n, of) => (of ? Math.round((100 * n) / of) : 0);

/** One section's state in a person's row: ✓ passed, ✗ (and how many
 *  attempts) not passed, — not taken, ◌ a score with no verdict. */
export function StateMark({ v, T }) {
  const st = v?.state || "none";
  const Icon = { pass: Check, fail: X, none: Minus, open: CircleDashed }[st];
  const title = [T.state[st], v?.attempts ? `${T.col.attempts}: ${v.attempts}` : null,
    v?.pct != null ? pctText(v.pct) : null].filter(Boolean).join(" · ");
  return (
    <span className="inline-flex items-center justify-center" title={title} aria-label={title}>
      <Icon size={15} strokeWidth={st === "none" ? 2 : 2.75} style={{ color: STATE_INK[st] }} aria-hidden />
    </span>
  );
}

/** The guide a section's person studies from, as a quiet link — or nothing
 *  when the section has no guide or the viewer cannot open the guides. */
export function GuideLink({ section, T, quiet = false }) {
  const navigate = useNavigate();
  const { can } = useGuideAccess();
  const slug = GUIDES[section];
  // `quiet`: nothing at all where there is no guide (a heading's end), «—» in a table cell
  if (!slug || !can(slug)) return quiet ? null : <span style={{ color: "var(--text-4)" }}>—</span>;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); navigate(guidePath(slug)); }}
      className="inline-flex items-center gap-1 cell-link" title={T.section[section]}>
      <BookOpen size={13} aria-hidden />{T.guide}
    </button>
  );
}

export const fmtDay = (iso) => {
  if (!iso) return "—";
  const [y, m, d] = String(iso).slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
};
