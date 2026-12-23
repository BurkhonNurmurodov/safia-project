import { ExternalLink } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { Meter, SplitBar, SplitLegend } from "../ui/Meter";
import { PersonLink } from "../people/peopleUtil";
import { openExternal } from "../../utils/openLink";
import { StateLine } from "./marks";
import { HEALTH, day, healthOf, oneName, phaseNames, phaseShare, reasonText, roadOf, useKaizenNames } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

/** One project: what is wrong, then its road phase by phase with the artifacts
 *  still owed at each, then who answers for it. */
export default function ProjectModal({ p, iteration, onClose, T }) {
  const { text, person } = useKaizenNames();
  const color = p.status === "active" ? (healthOf[p.health] || HEALTH[4]).color : "#94a3b8";
  const who = ["responsible", "co_leader", "orderer", "supervisor", "shift_manager"].filter((k) => p[k]);
  const facts = [
    [T.dates.started, p.started_on], [T.col.phaseDue, p.status === "active" ? p.phase_due : null],
    [T.col.deadline, p.deadline], [p.status === "completed" ? T.col.closed : T.col.stopped, p.status === "active" ? null : p.inactive_since], [T.dates.last, p.last_activity_on],
  ].filter(([, v]) => v);
  const names = phaseNames(roadOf(p), T);
  const t = p.tasks;
  const taskParts = t?.total ? [
    { key: "done", label: T.task.done, value: t.done, color: "#22c55e" },
    { key: "doing", label: T.task.doing, value: t.doing, color: "#eab308" },
    { key: "todo", label: T.task.todo, value: t.total - t.done - t.doing, color: "#94a3b8" },
  ] : null;
  const subtitle = [iteration || T.type[p.type], p.shift && fill(T.shiftN, { n: p.shift.replace(/\D/g, "") })].filter(Boolean).join(" · ");
  const dt = "text-xs";
  const dd = "text-sm mt-0.5 min-w-0";

  return (
    <Modal open onClose={onClose} title={text(p.title)} subtitle={subtitle} maxWidth="max-w-2xl" bodyClassName="px-5 py-4 space-y-5"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{T.close}</Button>
          {/^https?:\/\//.test(p.url) && (
            <Button variant="primary" icon={<ExternalLink size={14} />} onClick={() => openExternal(p.url)}>{T.open}</Button>
          )}
        </>
      )}>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {p.reasons.length ? p.reasons.map((r) => (
          <span key={r.code} className="inline-flex items-center gap-2 font-medium" style={{ color: healthOf[p.health]?.ink }}>
            <span aria-hidden className="w-2 h-2 rounded-full" style={{ background: color }} />{reasonText(r, T)}
          </span>
        )) : <StateLine p={p} T={T} />}
      </div>

      <ol className="space-y-0">
        {p.phases.map((f, i) => {
          const here = f.phase === p.phase;
          const ahead = f.phase > p.phase;
          const owes = p.owes.filter((o) => o.phase === f.phase);
          const extra = [f.review && fill(T.review, { n: f.review }), f.rework && fill(T.rework, { n: f.rework })].filter(Boolean).join(" · ");
          return (
            <li key={f.phase} className="relative flex gap-3 pb-4 last:pb-0" aria-current={here ? "step" : undefined}>
              {i < p.phases.length - 1 && <span aria-hidden className="absolute left-[13px] top-7 bottom-0 w-[2px]" style={{ background: "var(--border-md)" }} />}
              <span className="relative grid place-items-center w-7 h-7 rounded-full flex-shrink-0 text-xs font-semibold tabular-nums"
                style={{ background: "var(--bg-card)", color: ahead ? "var(--text-3)" : "var(--text-1)", border: `2px solid ${here ? color : "var(--border-md)"}` }}>{f.phase}</span>
              <div className="flex-1 min-w-0 pt-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={`text-sm ${here ? "font-semibold" : ""}`} style={{ color: ahead ? "var(--text-3)" : "var(--text-1)" }}>{names[i]}</span>
                  <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
                    {extra && <span className="mr-2">{extra}</span>}
                    {f.asked > 0 && <><b className="font-semibold" style={{ color: ahead ? "var(--text-3)" : "var(--text-1)" }}>{f.accepted}</b>/{f.asked}</>}
                  </span>
                </div>
                <div className="mt-1.5"><Meter value={phaseShare(p, f)} color="#22c55e" height={5} label={f.asked ? `${names[i]}: ${f.accepted}/${f.asked}` : names[i]} /></div>
                {owes.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {owes.map((o, j) => (
                      <li key={j} className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>
                        <span aria-hidden className="mt-[5px] w-2 h-2 rounded-full flex-shrink-0" style={{ border: "1.5px solid #f97316" }} />{text(o.name)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {taskParts && (
        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-sm" style={{ color: "var(--text-1)" }}>
            <span className="font-semibold">{T.tasks}</span>
            {t.late > 0 && <span className="text-[13px] font-medium" style={{ color: "var(--status-bad)" }}>{T.task.late}: {t.late}</span>}
          </div>
          <SplitBar parts={taskParts} height={8} />
          <SplitLegend parts={taskParts} />
        </div>
      )}

      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3" style={{ color: "var(--text-1)" }}>
        {who.map((k) => (
          <div key={k} className="min-w-0">
            <dt className={dt} style={{ color: "var(--text-3)" }}>{T.people[k]}</dt>
            <dd className={dd}><PersonLink name={oneName(p[k])}>{person(p[k])}</PersonLink></dd>
          </div>
        ))}
        {p.trackers.length > 0 && (
          <div className="min-w-0"><dt className={dt} style={{ color: "var(--text-3)" }}>{T.people.trackers}</dt><dd className={dd}>{p.trackers.map(person).join(", ")}</dd></div>
        )}
        {p.members > 0 && <div><dt className={dt} style={{ color: "var(--text-3)" }}>{T.people.members}</dt><dd className={`${dd} tabular-nums`}>{p.members}</dd></div>}
        {facts.map(([k, v]) => (
          <div key={k}><dt className={dt} style={{ color: "var(--text-3)" }}>{k}</dt><dd className={`${dd} tabular-nums`}>{day(v)}</dd></div>
        ))}
      </dl>
    </Modal>
  );
}
