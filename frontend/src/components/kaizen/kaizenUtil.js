import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { CATEGORY_COLORS, FOLD_COLOR } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";

// Orange text that reads on both themes, for its orange mark.
export const ATTENTION_INK = "color-mix(in srgb, #f97316 65%, var(--text-1))";

// The Kaizen app's own verdicts, worst first: the order the page sorts, stacks
// and lists them in. The platform's status palette: yellow is «in progress», grey «not started».
export const HEALTH = [
  { key: "overdue", color: "#ef4444", ink: "var(--status-bad)" },
  { key: "needs attention", color: "#f97316", ink: ATTENTION_INK },
  { key: "in work", color: "#eab308", ink: "var(--text-1)" },
  { key: "ready", color: "#22c55e", ink: "var(--status-ok)" },
  { key: "not started", color: "#94a3b8", ink: "var(--text-3)" },
];
export const healthOf = Object.fromEntries(HEALTH.map((h, i) => [h.key, { ...h, rank: i }]));

export const STOPPED = [
  { key: "on hold", color: CATEGORY_COLORS[4] },
  { key: "cancelled", color: CATEGORY_COLORS[16] },
  { key: "no longer relevant", color: FOLD_COLOR },
];

export const OUTCOMES = [
  { key: "full", color: "#22c55e", ink: "var(--status-ok)" },
  { key: "debt", color: "#f97316", ink: ATTENTION_INK },
  { key: "none", color: "#94a3b8", ink: "var(--text-2)" },   // Retail Improvement asks for no artifacts
];

// One hue per kind of project, none of them a status colour.
export const TYPE_COLOR = {
  kaizen: CATEGORY_COLORS[5], "seasonal-production": CATEGORY_COLORS[6], retail: CATEGORY_COLORS[7],
};

// Two roads: the six phases, and Retail Improvement's own four. A phase is
// picked by both, since phase 4 is «Rollout» on one and the last on the other.
export const roadOf = (p) => (p.type === "retail" ? "retail" : "main");
export const phaseKey = (p) => `${roadOf(p)}:${p.phase}`;
export const phaseNames = (road, T) => (road === "retail" ? T.retailPhase : T.phase);
/** How full a phase is, %. One that asks for no artifacts is full once left. */
export const phaseShare = (p, f) => (f.asked ? (100 * f.accepted) / f.asked : p.status === "completed" || f.phase < p.phase ? 100 : 0);

export const viewOf = (p) => (p.status === "active" ? "active" : p.status === "completed" ? "done" : "stopped");
/** What the coloured mark of a project says, in the view it is read in. */
export const stateOf = (p) => (p.status === "active" ? p.health
  : p.status === "completed" ? (p.owes.length ? "debt" : p.type === "retail" ? "none" : "full") : p.status);
export const inTrouble = (p) => p.reasons.length > 0;

export const day = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "—");

/** Titles and names arrive in the Kaizen app's three spellings; English reads
 *  the Latin one, a person's name in its English form. */
export function useKaizenNames() {
  const { lang } = useLang();
  const { tl } = useTranslit();
  const spell = (o) => (o ? o[lang === "uz_cyrl" ? "uz_cyr" : lang === "ru" ? "ru" : "uz"] || o.uz || "" : "");
  return { text: spell, person: (o) => (lang === "en" ? tl(spell(o)) : spell(o)) };
}

/** The name a person can be looked up by: Retail Improvement writes several in one line. */
export const oneName = (o) => (o.uz.includes(",") ? null : o.uz);

export const reasonText = (r, T) => fill(T.reason[r.code] ?? r.code, { n: r.days });
