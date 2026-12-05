import { UserX } from "lucide-react";
import ProfileAvatar from "../ui/ProfileAvatar";
import { PersonLink } from "./peopleUtil";

const LABEL = "text-[11px] font-semibold uppercase tracking-wider";

// One person answerable for a cell (/cells/:id, /skus/view): their avatar
// (their profile photo — `profileKey` says whose, "supervisor:<unit id>" /
// "leader:<profile id>" — else initials on the hue of their canonical name,
// the same hue the chat threads give them; a person with no platform profile,
// a technologist, passes no key — `photoUrl` is their Verifix face, where the
// viewer may see it), what they are to the cell, their whole name
// (wrapping, never cut) pressable into their «Xodim kartasi», and the notes
// that belong to them on one line under it. Nobody there: a dashed circle, the
// gap in words — amber where somebody has to be given (`warn`).
// `employeeId` opens the card by the Verifix id instead of searching the name
// (a cell's technologist, who is none of the cell's own workers); `plain`
// prints the name with no link at all — somebody the directory does not know.
// `className` is the tile's place in its grid (a span), never its skin.
export default function PersonTile({ role, raw, shown, code, empty, warn, meta, tip, action, employeeId, profileKey, photoUrl, plain = false, className = "" }) {
  const notes = (meta || []).filter(Boolean);
  return (
    <div className={`rounded-xl p-3 flex items-start gap-3 min-w-0 ${className}`}
         style={{ background: "var(--bg-inner)", border: `1px ${raw ? "solid" : "dashed"} ${raw ? "var(--border)" : warn ? "rgba(234,179,8,0.45)" : "var(--border-md)"}` }}>
      {raw ? (
        <ProfileAvatar name={shown} colorKey={raw} profileKey={profileKey || undefined} photoUrl={photoUrl || undefined} size={40} className="flex-shrink-0" />
      ) : (
        <span aria-hidden="true" className="w-10 h-10 rounded-full grid place-items-center flex-shrink-0"
              style={{ boxShadow: `inset 0 0 0 1.5px ${warn ? "#eab308" : "var(--border-md)"}`, color: warn ? "#eab308" : "var(--text-3)" }}>
          <UserX size={17} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className={LABEL} style={{ color: "var(--text-3)" }}>{role}</div>
        <div className="mt-0.5 text-sm font-medium leading-snug break-words"
             style={{ color: raw ? "var(--text-1)" : warn ? "var(--status-warn)" : "var(--text-3)" }}>
          {!raw ? empty : plain ? shown : (
            <PersonLink employeeId={employeeId} name={employeeId ? undefined : raw} code={code} title={tip || undefined}>{shown}</PersonLink>
          )}
        </div>
        {notes.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] min-w-0" style={{ color: "var(--text-3)" }}>
            {notes}
          </div>
        )}
        {action && <div className="mt-2.5">{action}</div>}
      </div>
    </div>
  );
}
