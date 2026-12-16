// «Uskunalar tozaligi» — one shift's three round windows as six clock fields
// (2026-12-09; the string they stand for: ./roundWindows.js). Used by the
// «Raund vaqtlari» tab and by the /equipment form. `inherit` is the shift's
// DEFAULT windows as text (2026-12-16) — what a machine left blank follows —
// stated under the fields, always, so the line never comes and goes.
import TimeField from "../../components/ui/TimeField";
import { fill } from "./ecText";
import { timesLine } from "./roundWindows";

export function RoundTimesFields({ value, onChange, T, idPrefix = "rt", inherit = "" }) {
  const set = (i, j, v) => onChange(value.map((p, k) => (k === i ? (j ? [p[0], v] : [v, p[1]]) : p)));
  return (
    <div className="space-y-2">
      {value.map(([a, b], i) => (
        <div key={i} className="grid grid-cols-[72px_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <span className="text-xs font-medium" style={{ color: "var(--text-2)" }}>{fill(T.roundN, { i: i + 1 })}</span>
          <TimeField id={`${idPrefix}-${i}-a`} value={a} onChange={(v) => set(i, 0, v)} clearable={false}
            aria-label={`${fill(T.roundN, { i: i + 1 })} · ${T.tm.from}`} />
          <span aria-hidden style={{ color: "var(--text-3)" }}>–</span>
          <TimeField id={`${idPrefix}-${i}-b`} value={b} onChange={(v) => set(i, 1, v)} clearable={false}
            aria-label={`${fill(T.roundN, { i: i + 1 })} · ${T.tm.to}`} />
        </div>
      ))}
      {inherit && (
        <p className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
          {fill(T.tm.stdHint, { t: timesLine(inherit) })}
        </p>
      )}
    </div>
  );
}
