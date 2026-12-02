// «Liderlar KPI» — a worker as HR's monthly compliance judged them (from
// November 2026, `services/category_hr.py`): the three checks — medical
// check, firm, the month's attestation (only where they sat one) — each in
// words, a failed one in red, and the worker's score (the mean of the checks
// that apply). One set of pieces for the tab's people table and the cell's
// explain dialog, so a worker reads the same in both.
import { dmy } from "./kpiUtil";

const BAD = "var(--status-bad)";

export const hrMed = (p, H, tx) => (p.med ? H.med[p.med] || tx(p.med) : H.none);
export const hrFirm = (p, H) => p.firm || H.none;
export const hrAtt = (p, H, tx) => (p.att
  ? `${tx(p.att[0] || "—")} → ${tx(p.att[1] || "—")}${p.att[2] ? `, ${dmy(p.att[2])}` : ""}: ${p.checks?.att ? H.passed : H.failed}`
  : "—");

// A check's word, red when it failed.
export function HrCheck({ ok, children }) {
  return <span style={ok === false ? { color: BAD, fontWeight: 500 } : undefined}>{children}</span>;
}

export function HrScore({ score }) {
  const pct = Math.round((score ?? 0) * 100);
  return (
    <span className="font-semibold tabular-nums" style={{ color: score >= 1 ? "var(--status-ok)" : BAD }}>{pct}%</span>
  );
}

// The checks in one wrapping line — a phone row and the explain dialog.
export function HrChecks({ p, H, tx }) {
  const c = p.checks || {};
  return (
    <div className="text-xs mt-0.5 flex flex-wrap gap-x-2" style={{ color: "var(--text-3)" }}>
      {p.grade && <span>{H.colGrade}: {tx(p.grade)}</span>}
      <span>{H.colMed}: <HrCheck ok={c.med}>{hrMed(p, H, tx)}</HrCheck></span>
      <span>{H.colFirm}: <HrCheck ok={c.firm}>{hrFirm(p, H)}</HrCheck></span>
      {p.att && <span>{H.colAtt}: <HrCheck ok={c.att}>{hrAtt(p, H, tx)}</HrCheck></span>}
    </div>
  );
}
