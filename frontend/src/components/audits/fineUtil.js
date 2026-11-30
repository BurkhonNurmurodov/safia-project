// «Jarimalar» helpers — the client twin of tech_audit.score_of and the colour
// a score wears (the audit bands' own, auditUtil.BANDS).

export const SCORE_COLOR = { 3: "#22c55e", 2: "#eab308", 1: "#f97316", 0: "#ef4444" };

// The month's figure → its score: strictly above a band's edge, else the worst.
export function scoreOf(pct, rule) {
  if (pct == null || !rule) return null;
  const bands = [...(rule.bands || [])].sort((a, b) => b.above - a.above);
  const hit = bands.find((b) => pct > Number(b.above));
  return hit ? hit.score : (rule.worst ?? 0);
}

// "2026-11" → «Noyabr 2026» (the calendar's own month names, `cal.m*`).
export const monthName = (ym, t, withYear = true) => {
  if (!ym) return "";
  const [y, m] = ym.split("-").map(Number);
  return withYear ? `${t(`cal.m${m - 1}`)} ${y}` : t(`cal.m${m - 1}`);
};
