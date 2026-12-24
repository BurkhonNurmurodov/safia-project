import { FOLD_COLOR } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";
import { MedAvatar } from "../../pages/medcheck/medShared";
import { HEALTH, OUTCOMES, STOPPED, TYPE_COLOR, healthOf, phaseShare, reasonText, stateOf, useKaizenNames, peopleOf } from "./kaizenUtil";

/** A person of the Kaizen app: soft-tinted initials on their name's own hue —
 *  the «Tibbiy ko'rik» avatar; the Kaizen app sends names, no photos. */
export function Face({ who, size = 28, className }) {
  const { person } = useKaizenNames();
  const one = peopleOf(who)[0]; // two leaders: the first one's face, both names beside it
  return <MedAvatar r={{ name: one?.uz || "" }} name={person(who)} size={size} className={className} />;
}

/** The kind of a project: its own hue, then its name (`bare`: the hue alone). */
export function KindMark({ type, T, bare = false }) {
  const dot = <span aria-hidden={!bare} role={bare ? "img" : undefined} aria-label={bare ? T.type[type] : undefined} title={bare ? T.type[type] : undefined}
    className="w-2 h-2 rounded-[3px] flex-shrink-0" style={{ background: TYPE_COLOR[type] || FOLD_COLOR }} />;
  if (bare) return dot;
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full" title={T.type[type]}>
      {dot}<span className="truncate">{T.type[type] || type}</span>
    </span>
  );
}

/** The phases of one project in its kind's hue: each filled by the share of
 *  its artifacts accepted, the one it stands on taller, and a phase it left
 *  with artifacts still owed showing the gap in red. */
export function PhaseStrip({ p, height = 6, label }) {
  const hue = TYPE_COLOR[p.type] || FOLD_COLOR;
  const live = p.status === "active";
  return (
    <span className="flex items-center gap-[3px] w-full" role="img" aria-label={label}>
      {p.phases.map((f) => {
        const here = live && f.phase === p.phase;
        const share = phaseShare(p, f);
        const owed = (f.phase < p.phase || !live) && f.asked > 0 && share < 100;
        return (
          <span key={f.phase} className="flex-1 rounded-full overflow-hidden"
            style={{ height: here ? height + 4 : height, background: owed ? "rgba(239,68,68,0.38)" : "var(--bg-accent)" }}>
            <span className="block h-full" style={{ width: `${share}%`, background: hue }} />
          </span>
        );
      })}
    </span>
  );
}

/** A project's state on one line. Only an exception carries a colour: a
 *  project in work says so in plain ink. «+1» when there are more reasons. */
export function Verdict({ p, T }) {
  let color; let ink; let text;
  if (p.status === "active") {
    const h = healthOf[p.health] || HEALTH[2];
    const loud = p.health === "overdue" || p.health === "needs attention" || p.health === "ready";
    color = loud ? h.color : null;
    ink = loud ? h.ink : p.reasons.length ? "var(--text-2)" : "var(--text-3)";
    text = p.reasons.length ? reasonText(p.reasons[0], T) : T.health[p.health] || p.health;
  } else if (p.status === "completed") {
    const o = OUTCOMES.find((x) => x.key === stateOf(p));
    color = o.key === "none" ? null : o.color; ink = o.ink;
    text = p.owes.length ? fill(T.missing, { n: p.owes.length }) : T.outcome[o.key];
  } else {
    color = STOPPED.find((s) => s.key === p.status)?.color || FOLD_COLOR;
    ink = "var(--text-2)"; text = T.status[p.status] || p.status;
  }
  const more = p.status === "active" ? p.reasons.length - 1 : 0;
  const title = more > 0 ? p.reasons.map((r) => reasonText(r, T)).join(" · ") : text;
  return (
    <span className="flex items-center gap-2 min-w-0" title={title}>
      <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color || "transparent" }} />
      <span className={`truncate ${color ? "font-medium" : ""}`} style={{ color: ink }}>{text}</span>
      {more > 0 && <span className="flex-shrink-0 tabular-nums" style={{ color: "var(--text-3)" }}>+{more}</span>}
    </span>
  );
}
