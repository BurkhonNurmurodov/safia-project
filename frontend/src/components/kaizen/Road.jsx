import { SplitLegend } from "../ui/Meter";
import { SectionHead } from "../ui/DataTable";
import { HEALTH, healthOf, phaseKey, phaseNames, roadOf } from "./kaizenUtil";
import { TypeMark } from "./marks";
import { fill } from "../../pages/kaizenPageText";

/**
 * The road: every project in progress as one square, piled at the phase it
 * stands on, in the colour of its health — the worst at the bottom, where the
 * eye starts. A phase and a verdict are both buttons that narrow the page.
 * `forLegend` / `forRoad` are the rows each half counts: each ignores its own
 * pick, so a pressed one never empties its neighbours. Retail Improvement has
 * four phases of its own, so its projects stand on a road of their own.
 */
const LANES = [["main", ["kaizen", "seasonal-production"]], ["retail", ["retail"]]];

export default function Road({ all, forLegend, forRoad, health, onHealth, phase, onPhase, T }) {
  const lanes = LANES.filter(([road]) => all.some((p) => roadOf(p) === road));
  const parts = HEALTH.map((h) => ({ ...h, label: T.health[h.key], value: forLegend.filter((p) => p.health === h.key).length }));
  return (
    <section className="rounded-2xl overflow-hidden @container" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead title={T.roadTitle} />
      <div className="px-4 sm:px-5 pt-4">
        <SplitLegend size="lg" parts={parts} picked={health} onPick={onHealth} className="!grid grid-cols-2 @md:grid-cols-3 @2xl:grid-cols-[repeat(5,auto)] !gap-x-6" />
      </div>
      {(lanes.length ? lanes : LANES.slice(0, 1)).map(([road, types], n) => (
        <div key={road} className="pt-5" style={n ? { borderTop: "1px solid var(--border)" } : undefined}>
          {lanes.length > 1 && (
            <div className="flex flex-wrap gap-x-4 px-4 sm:px-5 text-xs font-medium" style={{ color: "var(--text-2)" }}>
              {types.filter((k) => all.some((p) => p.type === k)).map((k) => <TypeMark key={k} type={k} T={T} />)}
            </div>
          )}
          <Lane road={road} forRoad={forRoad} phase={phase} onPhase={onPhase} T={T} />
        </div>
      ))}
    </section>
  );
}

function Lane({ road, forRoad, phase, onPhase, T }) {
  const names = phaseNames(road, T);
  return (
    <div className="relative grid px-1 sm:px-3 pb-3" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}>
      {names.map((name, i) => {
        const n = i + 1;
        const key = `${road}:${n}`;
        const here = forRoad.filter((p) => phaseKey(p) === key)
          .sort((a, b) => (healthOf[a.health]?.rank ?? 9) - (healthOf[b.health]?.rank ?? 9));
        const on = phase === key;
        return (
          <button key={n} type="button" onClick={() => onPhase(key)} disabled={!here.length && !on} aria-pressed={on}
            aria-label={`${n}. ${name}: ${fill(T.projects, { n: here.length })}`} title={`${n}. ${name}`}
            className="press-none relative flex flex-col items-center justify-end min-w-0 min-h-[120px] pt-4 pb-1 rounded-xl hover:bg-[var(--bg-inner)] disabled:hover:bg-transparent disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={on ? { background: "var(--bg-inner)" } : undefined}>
            <b className="text-lg font-semibold tabular-nums leading-none mb-2" style={{ color: here.length ? "var(--text-1)" : "var(--text-4)" }}>{here.length}</b>
            <span aria-hidden className="flex flex-wrap-reverse justify-center content-start gap-[3px] px-1.5 max-w-[132px]">
              {here.map((p) => (
                <span key={p.id} className="w-[9px] h-[9px] @xl:w-[14px] @xl:h-[14px] rounded-[3px]" style={{ background: (healthOf[p.health] || HEALTH[4]).color }} />
              ))}
            </span>
            {/* the road itself: one line under the piles, a numbered stop on it */}
            <span aria-hidden className="relative w-full mt-3 flex justify-center">
              <span className="absolute top-1/2 h-[2px] -translate-y-1/2" style={{ left: i ? 0 : "50%", right: i < names.length - 1 ? 0 : "50%", background: "var(--border-md)" }} />
              <span className="relative grid place-items-center w-7 h-7 rounded-full text-xs font-semibold tabular-nums"
                style={on ? { background: "var(--brand)", color: "var(--on-brand)" }
                  : { background: "var(--bg-card)", color: "var(--text-2)", border: "2px solid var(--border-md)" }}>{n}</span>
            </span>
            <span className="hidden @3xl:block mt-1.5 text-xs max-w-full truncate px-1" style={{ color: on ? "var(--text-1)" : "var(--text-3)" }}>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
