// «Brigadirlar reytingi» — THE place a figure becomes a score out of 5 and the
// scores a total (2026-12-08, the operator: «I should be able to give point out
// of 5 for each one of the metrics like it is in KPI»). The rule — each
// statistic's weight and its four edges, for the scores 5 · 4 · 3 · 2 — is the
// server's (`GET /api/leaderboard/rule`, services/brigadir_rule.py); `R` below
// is that answer, never a copy of it kept here.
//
// A figure is judged AS PRINTED, the platform's rule for every graded figure:
// a percent as the whole number the page shows, minutes to one decimal. A
// percent earns a score when it is strictly ABOVE the edge (HR's own concerns
// scale on «Liderlar KPI»: > 95 % → 5); a statistic in `R.lower` is minutes of
// waiting, where fewer is better, and earns it AT OR BELOW the edge. No edge
// reached → `R.worst`.

export const MAX_SCORE = 5;

const isLower = (R, key) => (R?.lower || []).includes(key);
export { isLower };

// The figure as the page prints it.
export const printedOf = (R, key, v) => (isLower(R, key) ? Number(Number(v).toFixed(1)) : Math.round(v));

export function scoreOf(R, key, v) {
  const m = R?.rule?.[key];
  if (v == null || !m) return null;
  const p = printedOf(R, key, v), lower = isLower(R, key), scores = R.scores || [5, 4, 3, 2];
  for (let i = 0; i < m.edges.length; i++) {
    if (lower ? p <= m.edges[i] : p > m.edges[i]) return scores[i];
  }
  return R.worst ?? 1;
}

// One brigadir, one period: every statistic's score, and the total out of 5 —
// Σ score × weight over the statistics the period HAS, ÷ their weights (a
// statistic with no figure is left out and its weight shared over the rest —
// the board's rule since 2026-10-23). The total is rounded to the two decimals
// it is printed with, so two brigadirs who READ the same are equal — and then
// `tie` orders them: the weighted mean of their percents (each counted to at
// most 100; minutes are no percent and stay out of it). `den` is the weight
// the total was shared over — a statistic's part of the total is
// score × weight ÷ den.
export function rate(R, figs) {
  const scores = {};
  let num = 0, den = 0, tNum = 0, tDen = 0;
  for (const key of R?.keys || []) {
    const v = figs[key];
    const sc = scoreOf(R, key, v);
    scores[key] = sc;
    if (sc == null) continue;
    const w = Number(R.rule[key].weight) || 0;
    num += sc * w; den += w;
    if (!isLower(R, key)) { tNum += Math.min(v, 100) * w; tDen += w; }
  }
  return {
    scores, den,
    total: den ? Math.round((num / den) * 100) / 100 : null,
    tie: tDen ? tNum / tDen : 0,
  };
}

// The tone a score or a total out of 5 wears: 4 and above green, 3 to 4
// amber, below 3 red — «Liderlar KPI»'s score tones (5 · 4 green, 3 amber,
// 2 · 1 red), which is what this is for a whole score.
export const toneOf = (v) => (v == null ? "none" : v >= 4 ? "ok" : v >= 3 ? "warn" : "bad");

// 15.12 → «15,12», 10 → «10» — a weight or an edge as the page prints it.
export const fmtNum = (n) => (n == null ? "—" : String(Math.round(Number(n) * 100) / 100).replace(".", ","));

// A statistic's scale as [label, score] rows, the best first: «> 95%» → 5 …
// «≤ 70%» → 1; for minutes «≤ 1» → 5 … «> 7,5» → 1. `unit` is printed after
// each number («%», « daq»).
export function bandLines(R, key, unit = "") {
  const m = R?.rule?.[key];
  if (!m) return [];
  const lower = isLower(R, key), scores = R.scores || [5, 4, 3, 2];
  const rows = m.edges.map((e, i) => [`${lower ? "≤" : ">"} ${fmtNum(e)}${unit}`, scores[i]]);
  const last = m.edges[m.edges.length - 1];
  rows.push([`${lower ? ">" : "≤"} ${fmtNum(last)}${unit}`, R.worst ?? 1]);
  return rows;
}
