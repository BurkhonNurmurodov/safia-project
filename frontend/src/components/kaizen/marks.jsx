import { FOLD_COLOR } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";
import { HEALTH, OUTCOMES, STOPPED, TYPE_COLOR, healthOf, phaseNames, phaseShare, reasonText, roadOf, stateOf } from "./kaizenUtil";

/** A project's state on one line: the colour, then the worst reason (or the
 *  verdict when nothing is wrong), «+1» when there are more. */
export function StateLine({ p, T }) {
  let color; let ink; let text;
  if (p.status === "active") {
    ({ color, ink } = healthOf[p.health] || HEALTH[4]);
    text = p.reasons.length ? reasonText(p.reasons[0], T) : T.health[p.health] || p.health;
  } else if (p.status === "completed") {
    ({ color, ink } = OUTCOMES.find((o) => o.key === stateOf(p)));
    text = p.owes.length ? fill(T.missing, { n: p.owes.length }) : T.outcome[stateOf(p)];
  } else {
    color = STOPPED.find((s) => s.key === p.status)?.color || FOLD_COLOR;
    ink = "var(--text-2)"; text = T.status[p.status] || p.status;
  }
  const more = p.reasons.length - 1;
  const title = p.reasons.length ? p.reasons.map((r) => reasonText(r, T)).join(" · ") : text;
  return (
    <span className="flex items-center gap-2 min-w-0" title={title}>
      <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
      <span className="truncate font-medium" style={{ color: ink }}>{text}</span>
      {more > 0 && <span className="flex-shrink-0 tabular-nums" style={{ color: "var(--text-3)" }}>+{more}</span>}
    </span>
  );
}

/** The phases of one project: each filled by the share of its artifacts
 *  accepted, the one it stands on ringed, then its number (`bare` leaves it out). */
export function PhaseTrack({ p, T, bare = false }) {
  const color = p.status === "active" ? (healthOf[p.health] || HEALTH[4]).color : "#94a3b8";
  const name = phaseNames(roadOf(p), T)[p.phase - 1];
  return (
    <span className="flex items-center gap-2.5" role="img" aria-label={`${p.phase}/${p.phases.length} · ${name}`} title={`${p.phase}. ${name}`}>
      <span className="flex flex-1 items-center gap-[3px]">
        {p.phases.map((f) => {
          const here = f.phase === p.phase;
          return (
            <span key={f.phase} className="flex-1 rounded-[3px] overflow-hidden"
              style={{ height: here ? 12 : 6, background: "var(--bg-accent)", boxShadow: here ? `0 0 0 1.5px ${color}` : undefined }}>
              <span className="block h-full" style={{ width: `${phaseShare(p, f)}%`, background: "#22c55e" }} />
            </span>
          );
        })}
      </span>
      {!bare && <b className="tabular-nums font-semibold" style={{ color: "var(--text-1)" }}>{p.phase}</b>}
    </span>
  );
}

export function TypeMark({ type, T }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full" title={T.type[type]}>
      <span aria-hidden className="w-2 h-2 rounded-[2px] flex-shrink-0" style={{ background: TYPE_COLOR[type] || FOLD_COLOR }} />
      <span className="truncate">{T.type[type] || type}</span>
    </span>
  );
}
