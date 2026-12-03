// «Hisobotlar» — «Lider hisobotlari» (2026-12-03, the operator: «Average Leader
// Monitoring Success Percentage»): the /leaders Monitoring tab's «O'rtacha
// muvaffaqiyat» — the mean Reyting of every leader in the scope, EVERY day of
// the window counting (a day nobody filed is 0 %), whole percent — per month
// of the report.
//
// Scored HERE, in the browser, by the board's own functions
// (`utils/leaderBoard.js`) over the checklist pool `/api/reports/checklist`
// ships — exactly as «Mening o'rnim» and «Brigadirlar reytingi» score theirs.
// A Python copy of the ranking would be a second leaderboard; the server only
// reserves the row (`client: "checklist"`) and the page fills it, so the
// downloaded file carries what the screen printed.
import {
  lastFinishedDay, inScope, rosterIn, boardScores, buildCutLeaders, buildCutUnits,
  buildStartLeaders, scopeBounds, poolRows, poolRoster,
} from "../../utils/leaderBoard";

const isoShift = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysOf = (from, to) => {
  const out = [];
  for (let d = from; d <= to; d = isoShift(d, 1)) out.push(d);
  return out;
};

/** ym → the month's average (whole %), or null where nobody was scored. Each
 *  month is cut at the last FINISHED day, as every leaders' board cuts its
 *  window; `shift` narrows rows, roster and a moved leader's days with the
 *  board's own `inScope` / `rosterIn` / `scopeBounds`. */
export function checklistByMonth(answer, shift = null) {
  const out = {};
  const months = answer?.months || [];
  if (!months.length) return out;
  const pool = answer.pool || {};
  const rows = poolRows(pool.rows);
  const roster = poolRoster(pool.roster);
  const cutAll = buildCutLeaders(pool.cutoffs,
    new Set(roster.filter((p) => p.filed).map((p) => p.name)), roster);
  const cutUnits = buildCutUnits(pool.cutUnits);
  const startAll = buildStartLeaders(roster);
  const cap = lastFinishedDay();
  for (const m of months) {
    const to = m.to < cap ? m.to : cap;
    if (to < m.from) { out[m.ym] = null; continue; }
    const sc = { from: m.from, to, shift: shift ?? null };
    const [cuts, starts] = scopeBounds(roster, sc, cutAll, startAll);
    const dates = daysOf(m.from, to);
    const list = boardScores("leader", rows.filter((r) => inScope(r, sc)), rosterIn(roster, sc),
      cuts, cutUnits, dates, dates.length, starts);
    // Monitoring's own headline: Math.round of the mean score.
    out[m.ym] = list.length ? Math.round(list.reduce((s, e) => s + e.score, 0) / list.length) : null;
  }
  return out;
}

/** The report with the reserved row(s) filled from `byMonth` — a NEW payload
 *  (the query's own answer is cached and shared): values per column, and the
 *  change against the month before, the server's own rule for a `pct` row. */
export function withChecklist(data, byMonth) {
  if (!data?.sections || !byMonth) return data;
  const yms = (data.months || []).map((m) => m.ym);
  const fill = (r) => {
    if (r.client !== "checklist") return r;
    const values = yms.map((y) => byMonth[y] ?? null);
    const cur = values[values.length - 1];
    const prev = values.length > 1 ? values[values.length - 2] : null;
    return { ...r, values, delta: cur != null && prev != null ? Math.round((cur - prev) * 10) / 10 : null };
  };
  return {
    ...data,
    sections: data.sections.map((s) => ({
      ...s,
      blocks: (s.blocks || []).map((b) => (b.rows?.some((r) => r.client === "checklist")
        ? { ...b, rows: b.rows.map(fill) } : b)),
    })),
  };
}
