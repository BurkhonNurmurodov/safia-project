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

// One hue per kind of project, none of them a status colour.
export const TYPE_COLOR = {
  kaizen: CATEGORY_COLORS[5], "seasonal-production": CATEGORY_COLORS[6], "seasonal-retail": CATEGORY_COLORS[7],
};

export const viewOf = (p) => (p.status === "active" ? "active" : p.status === "completed" ? "done" : "stopped");
/** What the coloured mark of a project says, in the view it is read in. */
export const stateOf = (p) => (p.status === "active" ? p.health
  : p.status === "completed" ? (p.owes.length ? "debt" : "full") : p.status);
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

export const reasonText = (r, T) => (r.code === "late" && r.days == null
  ? T.reason.lateNoDays : fill(T.reason[r.code] ?? r.code, { n: r.days }));
