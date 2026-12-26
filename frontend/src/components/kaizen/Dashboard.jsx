import { useState } from "react";
import { CalendarClock, CalendarRange, CheckCircle2, ChevronRight, Grid3x3, HeartPulse, ListChecks, TriangleAlert } from "lucide-react";
import { SectionHead } from "../ui/DataTable";
import { Meter, RankHead, RankRow, SplitBar, SplitLegend } from "../ui/Meter";
import StatTile from "../ui/StatTile";
import SegmentedToggle from "../ui/SegmentedToggle";
import Button from "../ui/Button";
import useIsMobile from "../../hooks/useIsMobile";
import { useLang } from "../../context/LangContext";
import { Face } from "./marks";
import {
  HEALTH, ITERATION_DOT, PHASE_COLOR, VIEW, avgProgress, byTrouble, day, daysTo, dueOf, iterationState, needsHelp, peopleOf, periodOf,
  phaseNames, reasonText, roadOf, shareOf, twoDigits, useKaizenNames, viewOf, yearOf,
} from "./kaizenUtil";
import { CATEGORY_COLORS } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";

const ATTENTION_TOP = 6;  // the list a manager reads at a glance; the rest are one press away
const SOON_TOP = 7;       // the deadlines of the next days; the rest of the two weeks unfold in place
const GRID_TOP = 20;      // the grid: every brigadir, the first twenty leaders
const SOON_DAYS = 14;
const HEAT = CATEGORY_COLORS[6];
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const row = "press-none w-full flex items-center gap-3 px-4 sm:px-5 py-3 text-left rounded-none outline-none hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]";
const line = { borderTop: "1px solid var(--border)" };
// name · one cell per iteration · total · chevron; below lg the name takes a line of
// its own (beside the sidebar a 768px tablet leaves the card 464px)
const GRID = "grid items-center gap-x-3 gap-y-1.5 px-4 sm:px-5 grid-cols-[minmax(0,1fr)_44px_14px] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_64px_14px] lg:gap-4";

const Quiet = ({ children, icon: Icon }) => (
  <div className="px-5 pb-4 pt-1 flex items-center gap-3 text-sm" style={{ color: "var(--text-2)" }}>
    {Icon && <span aria-hidden className="grid place-items-center w-9 h-9 rounded-xl flex-shrink-0" style={{ background: "rgba(34,197,94,0.14)", color: "var(--status-ok)" }}><Icon size={18} /></span>}
    {children}
  </div>
);

/**
 * «Boshqaruv paneli» — the Kaizen app's own dashboard, for the Production
 * Improvement Cycle: how many projects are in work and how far along, the four
 * figures a manager reads first, the projects that need somebody (late or sent
 * back), the health of the ones in work, their tasks, the
 * deadlines of the next two weeks, then the cycle iteration by iteration and
 * who ran its projects. Every verdict is the Kaizen app's (docs/kaizen.md);
 * what its dashboard draws from data it does not send — sessions, the activity
 * log, the reader's own work — is not here.
 */
export default function Dashboard({ projects, iterations, today, names, shiftName, iterationName, onOpen, onIteration, onRan, onAttention, T }) {
  const { text, person } = useKaizenNames();
  const { t } = useLang();
  const phone = useIsMobile();
  const [took, setTook] = useState("supervisor");
  const [allTook, setAllTook] = useState(false);
  const [allSoon, setAllSoon] = useState(false);
  const P = T.panel;

  const live = projects.filter((p) => p.status === "active");
  const eye = live.filter(needsHelp).sort(byTrouble);
  const overdue = live.filter((p) => p.health === "overdue").length;
  const done = projects.filter((p) => p.status === "completed").length;
  const hold = projects.filter((p) => p.status === "on hold").length;
  const gone = projects.filter((p) => p.status === "cancelled" || p.status === "no longer relevant").length;
  const left = (p) => (dueOf(p) && today ? daysTo(today, dueOf(p)) : null);
  const within = (n) => live.filter((p) => left(p) !== null && left(p) >= 0 && left(p) <= n);
  const soon = within(SOON_DAYS).sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
  const avg = avgProgress(live);
  const stands = PHASE_COLOR.map((color, i) => ({ key: i, label: T.phase[i], value: live.filter((p) => p.phase === i + 1).length, color })).filter((x) => x.value);
  const phaseOf = (p) => `${phaseNames(roadOf(p), T)[p.phase - 1]} · ${p.phase}/${p.phases.length}`;

  // ── the four figures ──
  const tile = (label, value, sub, ink, dot) => ({
    label, value, sub: phone ? undefined : sub, compact: phone,
    ink: value ? ink : phone ? undefined : "var(--text-3)", dot: value ? dot : "var(--text-4)",
  });
  const eyeInk = overdue ? ["var(--status-bad)", "#ef4444"] : ["var(--status-warn)", "#eab308"];

  // ── the health of the ones in work, and their tasks ──
  const health = HEALTH.map((h) => {
    const n = live.filter((p) => p.health === h.key).length;
    return { key: h.key, label: T.health[h.key], value: n, color: h.color, sub: `${shareOf(n, live.length)}%` };
  }).filter((x) => x.value);
  const sum = (k) => projects.reduce((s, p) => s + (p.tasks?.[k] || 0), 0);
  const tasks = { total: sum("total"), done: sum("done"), doing: sum("doing"), late: sum("late") };
  const taskParts = [
    { key: "done", label: T.task.done, value: tasks.done, color: "#22c55e" },
    { key: "doing", label: T.task.doing, value: tasks.doing, color: "#eab308" },
    { key: "todo", label: T.task.todo, value: Math.max(0, tasks.total - tasks.done - tasks.doing), color: "#94a3b8" },
  ];

  // ── the cycle, iteration by iteration ──
  const states = (list) => VIEW.map(({ key, color }) => ({ key, color, label: T.view[key], value: list.filter((p) => viewOf(p) === key).length }));
  const its = iterations.map((i) => {
    const list = projects.filter((p) => p.iteration_id === i.id);
    return { i, id: `${i.id}`, list, leaders: new Set(list.flatMap((p) => peopleOf(p.responsible).map((x) => x.uz))).size };
  });
  const topIt = Math.max(1, ...its.map((x) => x.list.length));
  const running = iterations.filter((i) => iterationState(i, today) === "running");
  const short = (i) => `${yearOf(i)} · ${i.number ?? "—"}`;

  // ── who ran them: a row per person, a column per iteration ──
  const keyOf = {
    leader: (p) => peopleOf(p.responsible).map((x) => x.uz),
    shift: (p) => (p.shift ? [p.shift] : []), supervisor: (p) => (p.supervisor ? [p.supervisor.uz] : []),
  };
  const tookOpts = ["supervisor", "leader", "shift"].filter((k) => projects.some((p) => keyOf[k](p).length));
  const tookBy = tookOpts.includes(took) ? took : tookOpts[0];
  const groups = new Map();
  if (tookBy) for (const p of projects) for (const k of keyOf[tookBy](p)) groups.set(k, [...(groups.get(k) || []), p]);
  const ran = [...groups].map(([k, list]) => ({ k, list, cells: iterations.map((i) => list.filter((p) => p.iteration_id === i.id)) }))
    .sort((a, b) => b.list.length - a.list.length || a.k.localeCompare(b.k));
  const topCell = Math.max(1, ...ran.flatMap((r) => r.cells.map((c) => c.length)));
  const strip = { gridTemplateColumns: `repeat(${iterations.length}, minmax(0, 1fr))` };
  const whoName = (k) => (tookBy === "shift" ? shiftName(k) : person(names[k]));
  // a cell's fill says how many; a dot on it that one of them needs somebody (red) or is still in work (yellow)
  const mark = (c) => (c.some(needsHelp) ? "#ef4444" : c.some((p) => p.status === "active") ? "#eab308" : null);
  const tone = (c) => (c.every((p) => viewOf(p) === "stopped") ? "#94a3b8" : HEAT);
  const marks = [["#ef4444", P.att, ran.some((x) => x.list.some(needsHelp))], ["#eab308", T.view.active, live.length > 0]].filter((m) => m[2]);

  const why = (p) => {
    const r = p.reasons[0];
    return `${r ? reasonText(r, T) : T.health[p.health] || p.health}${p.reasons.length > 1 ? ` +${p.reasons.length - 1}` : ""}`;
  };
  const whyInk = (p) => (p.health === "overdue" ? "var(--status-bad)" : "var(--status-warn)");
  const when = (n) => (n === 0 ? P.today : n === 1 ? P.tomorrow : fill(P.inDays, { n }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="grid">
          <StatTile label={P.active} value={live.length} unit={fill(P.heroNote, { n: projects.length })}
            sub={overdue > 0 ? <span className="font-medium" style={{ color: "var(--status-bad)" }}>{fill(P.overdueFlag, { n: overdue })}</span> : undefined}>
            <div className="space-y-3 pt-1">
              {avg != null && (
                <div>
                  <div className="flex items-baseline justify-between gap-3 mb-1.5 text-xs" style={{ color: "var(--text-3)" }}>
                    <span className="truncate">{P.avg}</span>
                    <b className="text-[13px] font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{avg}%</b>
                  </div>
                  <Meter value={avg} height={8} label={`${P.avg}: ${avg}%`} />
                </div>
              )}
              {stands.length > 0 && <div className="space-y-2"><SplitBar parts={stands} height={8} /><SplitLegend parts={stands} /></div>}
            </div>
          </StatTile>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <StatTile {...tile(P.att, eye.length, P.attSub, eyeInk[0], eyeInk[1])} />
          <StatTile {...tile(P.due7, within(7).length, P.due7Sub, "var(--status-warn)", "#eab308")} />
          <StatTile {...tile(P.done, done, fill(P.doneSub, { n: shareOf(done, projects.length) }), "var(--text-1)", "#22c55e")} />
          <StatTile {...tile(P.hold, hold, fill(P.holdSub, { n: gone }), "var(--text-1)", "#94a3b8")} />
        </div>
      </div>

      {/* Two stacks from xl up — what needs somebody and the cycle on the left, the
          readings of the projects in work on the right — so a long list on one
          side never opens a gap on the other. Below xl they are one column, in
          the order a manager reads: who needs me, how they stand, then the cycle. */}
      <div className="grid gap-4 lg:max-xl:grid-cols-2 xl:grid-cols-3 items-start">
        <div className="max-xl:contents xl:col-span-2 xl:flex xl:flex-col xl:gap-4 min-w-0">
          <section className="max-xl:order-1 lg:max-xl:col-span-2 rounded-2xl overflow-hidden min-w-0" style={card}>
            <SectionHead icon={TriangleAlert} color={CATEGORY_COLORS[4]} title={P.att} subtitle={P.attHint} flush
              right={!phone && eye.length > 0 && <span className="text-sm font-semibold tabular-nums" style={{ color: eyeInk[0] }}>{eye.length}</span>} />
            {!eye.length ? <Quiet icon={live.length ? CheckCircle2 : undefined}>{live.length ? P.attNone : P.attNoLive}</Quiet> : (
              <ul>
                {eye.slice(0, ATTENTION_TOP).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => onOpen(p)} className={row} style={line}>
                      <Face who={p.responsible} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium" style={{ color: "var(--text-1)" }} title={text(p.title)}>{text(p.title)}</span>
                        <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>
                          {[phaseOf(p), dueOf(p) && day(dueOf(p)), person(p.responsible)].filter(Boolean).join(" · ")}
                        </span>
                        <span className="sm:hidden block mt-0.5 text-xs font-medium" style={{ color: whyInk(p) }}>{why(p)}</span>
                      </span>
                      <span className="max-sm:hidden flex-shrink-0 max-w-[42%] truncate text-[13px] font-medium" style={{ color: whyInk(p) }} title={p.reasons.map((r) => reasonText(r, T)).join(" · ")}>{why(p)}</span>
                      <ChevronRight size={14} className="flex-shrink-0" style={{ color: "var(--text-4)" }} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {eye.length > ATTENTION_TOP && (
              <div className="px-4 py-2.5 text-center" style={line}>
                <Button size="sm" variant="ghost" onClick={onAttention}>{fill(T.an.more, { n: eye.length })}</Button>
              </div>
            )}
          </section>

          <section className="max-xl:order-4 lg:max-xl:col-span-2 rounded-2xl overflow-hidden min-w-0" style={card}>
            <SectionHead icon={CalendarRange} color={CATEGORY_COLORS[12]} title={P.iters} flush
              subtitle={running.length
                ? `${P.running}: ${running.map((i) => `${fill(T.cycle.iterNo, { n: twoDigits(i.number) })} · ${periodOf(i, t)}`).join(", ")}`
                : P.noRunning} />
            <RankHead stack title={T.f.iteration} figure={T.an.projects} tail={T.an.leaders} />
            <ul>
              {its.map(({ i, id, list, leaders }) => (
                <RankRow stack key={id} title={`${iterationName(id)} · ${day(i.starts_on)} – ${day(i.ends_on)}`} note={periodOf(i, t) || `${day(i.starts_on)} – ${day(i.ends_on)}`}
                  label={(
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className="truncate">{short(i)}</span>
                      {iterationState(i, today) === "running" && <span aria-hidden className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: ITERATION_DOT.running }} />}
                    </span>
                  )}
                  parts={states(list)} value={(100 * list.length) / topIt} valueText={list.length}
                  tail={<span style={{ color: "var(--text-2)" }}>{leaders}</span>} onClick={() => onIteration(id)} />
              ))}
            </ul>
            {!its.length && <Quiet>{T.cycle.none}</Quiet>}
            {its.length > 0 && (
              <div className="px-4 sm:px-5 py-2.5" style={line}><SplitLegend parts={states(projects).filter((x) => x.value)} /></div>
            )}
          </section>
        </div>

        <div className="max-xl:contents xl:flex xl:flex-col xl:gap-4 min-w-0">
          <section className="max-xl:order-2 rounded-2xl overflow-hidden min-w-0" style={card}>
            <SectionHead icon={HeartPulse} color={CATEGORY_COLORS[7]} title={P.health} subtitle={P.healthSub} flush />
            {health.length ? (
              <div className="px-5 pb-4 pt-1 space-y-2.5"><SplitBar parts={health} height={10} /><SplitLegend parts={health} /></div>
            ) : <Quiet>{P.attNoLive}</Quiet>}
          </section>

          <section className="max-xl:order-3 rounded-2xl overflow-hidden min-w-0" style={card}>
            <SectionHead icon={ListChecks} color={CATEGORY_COLORS[2]} title={P.tasks} subtitle={P.tasksSub} flush
              right={tasks.total > 0 && <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{tasks.total}</span>} />
            {tasks.total ? (
              <div className="px-5 pb-4 pt-1 space-y-2.5">
                <SplitBar parts={taskParts} height={10} /><SplitLegend parts={taskParts} />
                {tasks.late > 0 && <div className="text-xs font-medium" style={{ color: "var(--status-bad)" }}>{fill(P.tasksLate, { n: tasks.late })}</div>}
              </div>
            ) : <Quiet>{P.tasksNone}</Quiet>}
          </section>

          <section className="max-xl:order-5 lg:max-xl:col-span-2 rounded-2xl overflow-hidden min-w-0" style={card}>
            <SectionHead icon={CalendarClock} color={CATEGORY_COLORS[8]} title={P.soon} subtitle={P.soonSub} flush
              right={soon.length > 0 && <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{soon.length}</span>} />
            {!soon.length ? <Quiet>{P.soonNone}</Quiet> : (
              <ul>
                {(allSoon ? soon : soon.slice(0, SOON_TOP)).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => onOpen(p)} className={row} style={line}>
                      <span aria-hidden className="flex flex-col items-center justify-center w-10 h-10 rounded-xl flex-shrink-0" style={{ background: "var(--bg-inner)" }}>
                        <b className="text-[15px] leading-none font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{Number(dueOf(p).slice(8, 10))}</b>
                        <span className="mt-0.5 text-[10px] leading-none uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{t(`cal.m${Number(dueOf(p).slice(5, 7)) - 1}`).slice(0, 3)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium" style={{ color: "var(--text-1)" }} title={text(p.title)}>{text(p.title)}</span>
                        <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>{[phaseOf(p), person(p.responsible)].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="flex-shrink-0 text-xs font-medium tabular-nums whitespace-nowrap" style={{ color: left(p) <= 1 ? "var(--status-warn)" : "var(--text-3)" }}>{when(left(p))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {soon.length > SOON_TOP && (
              <div className="px-4 py-2.5 text-center" style={line}>
                <Button size="sm" variant="ghost" onClick={() => setAllSoon((v) => !v)}>{allSoon ? T.an.less : fill(T.an.more, { n: soon.length })}</Button>
              </div>
            )}
          </section>
        </div>
      </div>

      {ran.length > 0 && (
        <section className="rounded-2xl overflow-hidden" style={card}>
          <SectionHead icon={Grid3x3} color={HEAT} title={T.an.took} flush
            right={tookOpts.length > 1 && <SegmentedToggle size="sm" value={tookBy} onChange={(v) => { setTook(v); setAllTook(false); }} options={tookOpts.map((k) => [k, T.f[k]])} />} />
          <div className={`${GRID} min-h-[48px] py-2`}>
            <h2 className="m-0 text-xs font-semibold uppercase tracking-[0.07em] truncate max-lg:col-span-3" style={{ color: "var(--text-3)" }}>{T.f[tookBy]}</h2>
            <span className="grid gap-1" style={strip}>
              {iterations.map((i) => (
                <span key={i.id} className="text-[11px] sm:text-xs text-center tabular-nums truncate" style={{ color: "var(--text-3)" }} title={iterationName(`${i.id}`)}>
                  <span className="lg:hidden">{`${yearOf(i).slice(2)}·${i.number ?? "—"}`}</span>
                  <span className="max-lg:hidden">{short(i)}</span>
                </span>
              ))}
            </span>
            <span className="text-[11px] sm:text-xs text-right" style={{ color: "var(--text-3)" }}>{T.an.total}</span>
            <span />
          </div>
          <ul>
            {(allTook ? ran : ran.slice(0, GRID_TOP)).map(({ k, list, cells }) => (
              <li key={k}>
                <button type="button" onClick={() => onRan(tookBy, k)} title={whoName(k)}
                  className={`${GRID} w-full min-h-[52px] py-2 max-lg:py-2.5 text-left rounded-none outline-none hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]`} style={line}>
                  <span className="flex items-center gap-2.5 min-w-0 max-lg:col-span-3">
                    {tookBy !== "shift" && <Face who={names[k]} size={28} />}
                    <span className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{whoName(k)}</span>
                  </span>
                  <span className="grid gap-1" style={strip}>
                    {cells.map((c, n) => (
                      <span key={iterations[n].id} title={`${iterationName(`${iterations[n].id}`)}: ${fill(T.projects, { n: c.length })}`}
                        className="relative h-7 rounded-md flex items-center justify-center text-xs font-semibold tabular-nums"
                        style={c.length
                          ? { color: "var(--text-1)", background: `color-mix(in srgb, ${tone(c)} ${Math.round(14 + (36 * c.length) / topCell)}%, transparent)` }
                          : { background: "var(--bg-inner)", opacity: 0.55 }}>
                        {c.length || ""}
                        {mark(c) && <span aria-hidden className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 w-1.5 h-1.5 rounded-full" style={{ background: mark(c) }} />}
                      </span>
                    ))}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-right" style={{ color: "var(--text-1)" }}>{list.length}</span>
                  <ChevronRight size={14} className="flex-shrink-0" style={{ color: "var(--text-4)" }} />
                </button>
              </li>
            ))}
          </ul>
          {ran.length > GRID_TOP && (
            <div className="px-4 py-2.5 text-center" style={line}>
              <Button size="sm" variant="ghost" onClick={() => setAllTook((v) => !v)}>{allTook ? T.an.less : fill(T.an.more, { n: ran.length })}</Button>
            </div>
          )}
          {marks.length > 0 && (
            <div className="px-4 sm:px-5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]" style={{ ...line, color: "var(--text-3)" }}>
              {marks.map(([color, label]) => (
                <span key={color} className="inline-flex items-center gap-1.5"><span aria-hidden className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />{label}</span>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
