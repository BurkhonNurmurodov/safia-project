// «Uskunalar tozaligi» — one shift's three round windows (2026-12-09), stored
// as ONE string per shift on the machine: «08:00-10:00, 12:00-14:00,
// 16:00-18:00», "" = none of its own (the machine follows the default windows,
// `equipment_clean_day.DEFAULT_TIMES`, 2026-12-16). The server's
// `equipment_clean_day.check_times` is the judge of what is valid; these only
// move the string to six fields and back.
export const ROUNDS = 3;
const BLANK = () => Array.from({ length: ROUNDS }, () => ["", ""]);

// "08:00-10:00, 12:00-14:00, 16:00-18:00" → [["08:00","10:00"], …]
export function splitTimes(text) {
  const out = BLANK();
  String(text || "").split(/[,;\n]/).filter((p) => p.trim()).slice(0, ROUNDS).forEach((p, i) => {
    const [a = "", b = ""] = p.split(/[-–—]/).map((x) => x.trim());
    out[i] = [a.padStart(5, "0"), b.padStart(5, "0")].map((x) => (x === "00000" ? "" : x));
  });
  return out;
}

// back to the stored string; null when only some of the six are filled
export function joinTimes(pairs) {
  const flat = pairs.flat();
  if (flat.every((x) => !x)) return "";
  if (flat.some((x) => !x)) return null;
  return pairs.map(([a, b]) => `${a}-${b}`).join(", ");
}

// the windows as the tables print them: «08:00–10:00 · 12:00–14:00 · …»
export const timesLine = (text) => (text
  ? splitTimes(text).map(([a, b]) => `${a}–${b}`).join(" · ")
  : "");
