// «Nazorat» · the first card: how much of the plant is under photo control
// (2026-12-16). A machine owes its rounds on a shift only once it has BOTH
// photo sets, that shift's person and its round times
// (`equipment_clean_day.missing`); this card counts each requirement over the
// machines in scope, so the work left reads as a short checklist — each line
// with the one action that closes it — and the card leaves the page once
// nothing is left. Fed by `board.coverage` (one row per unit), summed under
// the page's plant and brigadir picks.
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Meter } from "../../components/ui/Meter";
import Button from "../../components/ui/Button";
import { fill } from "./ecText";

// progress, not a verdict: one neutral hue for every requirement
const PROGRESS = "#3b82f6";

function sumCoverage(rows) {
  const z = () => ({ 1: 0, 2: 0 });
  const t = { machines: 0, setup: 0, person: z(), times: z(), ready: z() };
  for (const r of rows) {
    t.machines += r.machines;
    t.setup += r.setup;
    for (const s of [1, 2]) {
      t.person[s] += r.person?.[s] || 0;
      t.times[s] += r.times?.[s] || 0;
      t.ready[s] += r.ready?.[s] || 0;
    }
  }
  return t;
}

export default function Coverage({ rows, shifts, T, canRegister, onSetup, onTimes }) {
  const navigate = useNavigate();
  const C = T.cov;
  const t = useMemo(() => sumCoverage(rows), [rows]);
  const n = t.machines;
  // what is left, in the order the work is done: photos → people → times
  const lines = useMemo(() => {
    const out = [];
    if (t.setup < n) out.push({ key: "photos", label: C.photos, d: t.setup, go: onSetup && { label: C.go.photos, on: onSetup } });
    shifts.forEach((s) => {
      if (t.person[s] < n) {
        out.push({ key: `person${s}`, label: fill(C.person, { s }), d: t.person[s],
          go: canRegister ? { label: C.go.person, on: () => navigate("/equipment") } : null });
      }
    });
    shifts.forEach((s) => {
      if (t.times[s] < n) {
        out.push({ key: `times${s}`, label: fill(C.times, { s }), d: t.times[s],
          go: onTimes ? { label: C.go.times, on: onTimes } : null });
      }
    });
    return out;
  }, [t, n, shifts, C, canRegister, onSetup, onTimes, navigate]);
  if (!n || !lines.length) return null;

  return (
    <section aria-label={C.title} className="rounded-2xl p-4 md:p-5 grid gap-5 xl:gap-8 xl:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{C.title}</div>
        <div className={`mt-2 grid gap-x-6 gap-y-3 ${shifts.length > 1 ? "grid-cols-2 xl:grid-cols-1" : ""}`}>
          {shifts.map((s) => (
            <div key={s} className="min-w-0">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-[30px] leading-8 font-bold tabular-nums" style={{ color: "var(--text-1)" }}>{t.ready[s]}</span>
                <span className="text-[13px] tabular-nums" style={{ color: "var(--text-3)" }}>{fill(C.of, { n })}</span>
              </div>
              <div className="text-[12px]" style={{ color: "var(--text-2)" }}>{fill(T.shiftN, { s })}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{C.need}</div>
        <ul className="mt-1">
          {lines.map((l, i) => (
            <li key={l.key} className="grid items-center gap-x-4 gap-y-1.5 py-2.5 grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_4.5rem_8.5rem]"
              style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
              <span className="text-[13px] truncate" style={{ color: "var(--text-1)" }} title={l.label}>{l.label}</span>
              <span className="max-md:col-span-2 max-md:order-last">
                <Meter value={(l.d * 100) / n} color={PROGRESS} label={fill(C.tip, { d: l.d, n })} />
              </span>
              <span className="text-right text-[13px] tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}>
                <b style={{ color: "var(--text-1)" }}>{l.d}</b> / {n}
              </span>
              <span className="max-md:hidden text-right">
                {l.go && (
                  <Button variant="ghost" size="sm" onClick={l.go.on} className="-mr-2">
                    {l.go.label}<ChevronRight size={14} aria-hidden />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {/* a phone: the actions under the list, one row */}
        <div className="md:hidden mt-2 flex flex-wrap gap-2">
          {lines.filter((l, i) => l.go && lines.findIndex((x) => x.go?.label === l.go.label) === i).map((l) => (
            <Button key={l.key} variant="secondary" size="lg" onClick={l.go.on}>
              {l.go.label}<ChevronRight size={14} aria-hidden />
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}
