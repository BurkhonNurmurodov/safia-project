import { FOLD_COLOR } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";
import ProfileAvatar from "../ui/ProfileAvatar";
import { PersonLink } from "../people/peopleUtil";
import { HEALTH, OUTCOMES, STOPPED, healthOf, oneName, phaseHue, phaseShare, reasonText, stateOf, useKaizenNames, useTie, peopleOf } from "./kaizenUtil";

/** A person of the Kaizen app. The app sends a name and no photo, so the face
 *  is the platform's: the photo of the profile the person is tied to, else
 *  their Verifix face, else soft-tinted initials on the name's own hue (the
 *  «Tibbiy ko'rik» avatar) — which is also how somebody tied to nothing reads. */
export function Face({ who, size = 28, className }) {
  const { person } = useKaizenNames();
  const one = peopleOf(who)[0]; // two leaders: the first one's face, both names beside it
  const tie = useTie(one);
  const face = tie?.profile && tie.ver ? { profileKey: tie.profile, photoVer: tie.ver }
    : tie?.photo ? { photoUrl: `/api/kaizen/photo/${encodeURIComponent(tie.id)}?size=${size > 48 ? 192 : 96}` } : null;
  return <ProfileAvatar soft name={person(one)} colorKey={one?.uz || ""} size={size} className={className} {...face} />;
}

/** A person's name as the way to their «Xodim kartasi»: straight to the card
 *  of the Verifix person they are tied to; a name tied to nobody opens the
 *  name search, as every name here did before. */
export function Who({ who, className, title }) {
  const { person } = useKaizenNames();
  const tie = useTie(who);
  return <PersonLink employeeId={tie?.id} name={oneName(who)} className={className} title={title}>{person(who)}</PersonLink>;
}

/** The phases of one project, each in its own hue: filled by the share of
 *  its artifacts accepted, the one it stands on taller, and a phase it left
 *  with artifacts still owed showing the gap in red. */
export function PhaseStrip({ p, height = 6, label }) {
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
            <span className="block h-full" style={{ width: `${share}%`, background: phaseHue(f.phase) }} />
          </span>
        );
      })}
    </span>
  );
}

/** A project's state on one line. Only an exception carries a colour: a
 *  project in work says so in plain ink. «+1» when there are more reasons.
 *  `flush`: no empty slot where there is no mark (a phone row — the table
 *  keeps the slot, so its column of words stays one line). */
export function Verdict({ p, T, flush = false }) {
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
      {(color || !flush) && <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color || "transparent" }} />}
      <span className={`truncate ${color ? "font-medium" : ""}`} style={{ color: ink }}>{text}</span>
      {more > 0 && <span className="flex-shrink-0 tabular-nums" style={{ color: "var(--text-3)" }}>+{more}</span>}
    </span>
  );
}
