import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { CATEGORY_COLORS, FOLD_COLOR } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";

// The Kaizen app's own verdicts, worst first: the order the page sorts and
// lists them in. Only the exceptions wear a status colour — late red, sent back
// yellow, ready green; a project simply in work wears none, so a page of
// healthy projects is not a page of one colour.
export const HEALTH = [
  { key: "overdue", color: "#ef4444", ink: "var(--status-bad)" },
  { key: "needs attention", color: "#eab308", ink: "var(--status-warn)" },
  { key: "in work", color: "#94a3b8", ink: "var(--text-2)" },
  { key: "ready", color: "#22c55e", ink: "var(--status-ok)" },
  { key: "not started", color: "#cbd5e1", ink: "var(--text-3)" },
];
export const healthOf = Object.fromEntries(HEALTH.map((h, i) => [h.key, { ...h, rank: i }]));
/** The projects a manager is needed on: late, or work sent back. */
export const needsHelp = (p) => p.status === "active" && (p.health === "overdue" || p.health === "needs attention");
export const lateDays = (p) => p.reasons.find((r) => r.code === "late")?.days ?? 0;
// Worst first: the verdict, then the days late; closed ones by their last day.
export const byTrouble = (a, b) => (healthOf[a.health]?.rank ?? 9) - (healthOf[b.health]?.rank ?? 9)
  || lateDays(b) - lateDays(a) || b.reasons.length - a.reasons.length || b.owes.length - a.owes.length
  || String(b.inactive_since || "").localeCompare(String(a.inactive_since || ""));

export const STOPPED = [
  { key: "on hold", color: CATEGORY_COLORS[4] },
  { key: "cancelled", color: CATEGORY_COLORS[16] },
  { key: "no longer relevant", color: FOLD_COLOR },
];

export const OUTCOMES = [
  { key: "full", color: "#22c55e", ink: "var(--status-ok)" },
  { key: "debt", color: "#eab308", ink: "var(--status-warn)" },
  { key: "none", color: "#94a3b8", ink: "var(--text-2)" },   // Retail Improvement asks for no artifacts
];

// One hue per PHASE, cool to warm along the road — the page shows one kind of
// project (the Production Improvement Cycle), so the phase is what tells things
// apart. None is a verdict's colour: red, yellow and green stay the exceptions'.
export const PHASE_COLOR = [10, 2, 8, 5, 11, 7].map((i) => CATEGORY_COLORS[i]);
export const phaseHue = (n) => PHASE_COLOR[n - 1] || FOLD_COLOR;

// Two roads: the six phases, and Retail Improvement's own four. A phase is
// picked by both, since phase 4 is «Rollout» on one and the last on the other.
export const roadOf = (p) => (p.type === "retail" ? "retail" : "main");
export const phaseKey = (p) => `${roadOf(p)}:${p.phase}`;
export const phaseNames = (road, T) => (road === "retail" ? T.retailPhase : T.phase);
/** How full a phase is, %. One that asks for no artifacts is full once left. */
export const phaseShare = (p, f) => (f.asked ? (100 * f.accepted) / f.asked : p.status === "completed" || f.phase < p.phase ? 100 : 0);

export const viewOf = (p) => (p.status === "active" ? "active" : p.status === "completed" ? "done" : "stopped");
// …and the colour each wears where projects are COUNTED by it (the project status palette).
export const VIEW = [{ key: "done", color: "#22c55e" }, { key: "active", color: "#eab308" }, { key: "stopped", color: "#94a3b8" }];
/** What the coloured mark of a project says, in the view it is read in. */
export const stateOf = (p) => (p.status === "active" ? p.health
  : p.status === "completed" ? (p.owes.length ? "debt" : p.type === "retail" ? "none" : "full") : p.status);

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

/** A leader field may name several people joined by commas (Retail does):
 *  each one apart, every spelling split alike — or the whole as one person
 *  when the spellings do not split into the same number. */
export const peopleOf = (o) => {
  if (!o?.uz) return [];
  const cut = Object.entries(o).map(([k, v]) => [k, String(v || "").split(",").map((x) => x.trim()).filter(Boolean)]);
  const n = cut[0][1].length;
  if (n < 2 || cut.some(([, a]) => a.length !== n)) return [o];
  return Array.from({ length: n }, (_, i) => Object.fromEntries(cut.map(([k, a]) => [k, a[i]])));
};

export const reasonText = (r, T) => fill(T.reason[r.code] ?? r.code, { n: r.days });
