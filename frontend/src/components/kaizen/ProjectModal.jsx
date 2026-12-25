import { ExternalLink } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { Meter, SplitBar, SplitLegend } from "../ui/Meter";
import { PersonLink } from "../people/peopleUtil";
import { openExternal } from "../../utils/openLink";
import { Face, Verdict } from "./marks";
import { day, healthOf, oneName, phaseHue, phaseNames, phaseShare, reasonText, roadOf, useKaizenNames } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

const cap = "text-xs";

/** One project: who leads it and what is wrong, its dates, then its phases one
 *  by one with the artifacts each still owes, its tasks and its people. */
export default function ProjectModal({ p, iteration, onClose, T }) {
  const { text, person } = useKaizenNames();
  const live = p.status === "active";
  const loud = live && (p.health === "overdue" || p.health === "needs attention");
  const names = phaseNames(roadOf(p), T);
  const dates = [
    [T.dates.started, p.started_on], [T.col.phaseDue, live ? p.phase_due : null], [T.col.deadline, p.deadline],
    [p.status === "completed" ? T.col.closed : T.col.stopped, live ? null : p.inactive_since], [T.dates.last, p.last_activity_on],
  ].filter(([, v]) => v);
  const late = live && p.reasons.some((r) => r.code === "late");
  const team = ["co_leader", "orderer", "supervisor", "shift_manager"].filter((k) => p[k]).map((k) => [T.people[k], p[k]])
    .concat(p.trackers.map((x) => [T.people.trackers, x]));
  const t = p.tasks;
  const taskParts = t?.total ? [
    { key: "done", label: T.task.done, value: t.done, color: "#22c55e" },
    { key: "doing", label: T.task.doing, value: t.doing, color: phaseHue(p.phase) },
    { key: "todo", label: T.task.todo, value: t.total - t.done - t.doing, color: "#94a3b8" },
  ] : null;
  const subtitle = [iteration, p.shift && fill(T.shiftN, { n: p.shift.replace(/\D/g, "") })].filter(Boolean).join(" · ");
  const h3 = "m-0 mb-2.5 text-xs font-semibold uppercase tracking-[0.07em]";

  return (
    <Modal open onClose={onClose} title={text(p.title)} subtitle={subtitle} maxWidth="max-w-2xl" bodyClassName="px-5 py-4 space-y-6"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{T.close}</Button>
          {/^https?:\/\//.test(p.url) && (
            <Button variant="primary" icon={<ExternalLink size={14} />} onClick={() => openExternal(p.url)}>{T.open}</Button>
          )}
        </>
      )}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {p.responsible && (
          <div className="flex items-center gap-3 min-w-0 flex-1 basis-56">
            <Face who={p.responsible} size={44} />
            <div className="min-w-0">
              <div className="text-[15px] font-semibold truncate" style={{ color: "var(--text-1)" }}>
                <PersonLink name={oneName(p.responsible)}>{person(p.responsible)}</PersonLink>
              </div>
              <div className={cap} style={{ color: "var(--text-3)" }}>{T.people.responsible}</div>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1 text-sm">
          {loud ? p.reasons.map((r) => (
            <span key={r.code} className="inline-flex items-center gap-2 font-medium" style={{ color: healthOf[p.health].ink }}>
              <span aria-hidden className="w-2 h-2 rounded-full" style={{ background: healthOf[p.health].color }} />{reasonText(r, T)}
            </span>
          )) : <Verdict p={p} T={T} />}
        </div>
      </div>

      {dates.length > 0 && (
        <dl className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))" }}>
          {dates.map(([k, v]) => (
            <div key={k} className="rounded-xl px-2.5 sm:px-3 py-2.5 min-w-0" style={{ background: "var(--bg-inner)" }}>
              <dt className={`${cap} truncate`} style={{ color: "var(--text-3)" }}>{k}</dt>
              <dd className="m-0 mt-0.5 text-[13px] sm:text-sm font-semibold tabular-nums" style={{ color: late && k === T.col.deadline ? "var(--status-bad)" : "var(--text-1)" }}>{day(v)}</dd>
            </div>
          ))}
        </dl>
      )}

      <section>
        <h3 className={h3} style={{ color: "var(--text-3)" }}>{T.col.phases}</h3>
        <ol className="m-0 p-0 list-none">
          {p.phases.map((f, i) => {
            const here = live && f.phase === p.phase;
            const ahead = live && f.phase > p.phase;
            const hue = phaseHue(f.phase);
            const owes = p.owes.filter((o) => o.phase === f.phase);
            const extra = [f.review && fill(T.review, { n: f.review }), f.rework && fill(T.rework, { n: f.rework })].filter(Boolean).join(" · ");
            return (
              <li key={f.phase} className="relative flex gap-3 pb-4 last:pb-0" aria-current={here ? "step" : undefined}>
                {i < p.phases.length - 1 && <span aria-hidden className="absolute left-[13px] top-7 bottom-0 w-[2px]" style={{ background: ahead || here ? "var(--border-md)" : hue, opacity: ahead || here ? 1 : 0.45 }} />}
                <span className="relative grid place-items-center w-7 h-7 rounded-full flex-shrink-0 text-xs font-semibold tabular-nums"
                  style={ahead ? { background: "var(--bg-inner)", color: "var(--text-3)" }
                    : here ? { background: "var(--bg-card)", color: "var(--text-1)", boxShadow: `inset 0 0 0 2px ${hue}` }
                      : { background: hue, color: "#fff" }}>{f.phase}</span>
                <div className="flex-1 min-w-0 pt-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`text-sm ${here ? "font-semibold" : ""}`} style={{ color: ahead ? "var(--text-3)" : "var(--text-1)" }}>{names[i]}</span>
                    <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
                      {extra && <span className="mr-2">{extra}</span>}
                      {f.asked > 0 && <><b className="font-semibold" style={{ color: ahead ? "var(--text-3)" : "var(--text-1)" }}>{f.accepted}</b>/{f.asked}</>}
                    </span>
                  </div>
                  {f.asked > 0 && <div className="mt-1.5"><Meter value={phaseShare(p, f)} color={hue} height={6} label={`${names[i]}: ${f.accepted}/${f.asked}`} /></div>}
                  {owes.length > 0 && (
                    <ul className="mt-2 p-0 list-none space-y-1">
                      {owes.map((o, j) => (
                        <li key={j} className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>
                          <span aria-hidden className="mt-[5px] w-2 h-2 rounded-full flex-shrink-0" style={{ boxShadow: `inset 0 0 0 1.5px ${ahead || here ? "var(--text-4)" : "#ef4444"}` }} />{text(o.name)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {taskParts && (
        <section>
          <h3 className={`${h3} flex items-baseline justify-between`} style={{ color: "var(--text-3)" }}>
            {T.tasks}
            {t.late > 0 && <span className="normal-case tracking-normal text-[13px] font-medium" style={{ color: "var(--status-bad)" }}>{T.task.late}: {t.late}</span>}
          </h3>
          <div className="space-y-2"><SplitBar parts={taskParts} height={8} /><SplitLegend parts={taskParts} /></div>
        </section>
      )}

      {(team.length > 0 || p.members > 0) && (
        <section>
          <h3 className={`${h3} flex items-baseline justify-between`} style={{ color: "var(--text-3)" }}>
            {T.team}
            {p.members > 0 && <span className="normal-case tracking-normal text-[13px] font-medium tabular-nums">{T.people.members}: {p.members}</span>}
          </h3>
          <ul className="m-0 p-0 list-none grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
            {team.map(([role, who], i) => (
              <li key={i} className="flex items-center gap-2.5 min-w-0">
                <Face who={who} size={32} />
                <span className="min-w-0">
                  <span className="block truncate text-sm" style={{ color: "var(--text-1)" }}><PersonLink name={oneName(who)}>{person(who)}</PersonLink></span>
                  <span className={`block ${cap}`} style={{ color: "var(--text-3)" }}>{role}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Modal>
  );
}
