import { useState } from "react";
import { CalendarRange, ChevronRight, FileWarning, Grid3x3, Milestone, Users } from "lucide-react";
import { SectionHead } from "../ui/DataTable";
import { RankHead, RankRow, SplitLegend } from "../ui/Meter";
import SegmentedToggle from "../ui/SegmentedToggle";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { Face } from "./marks";
import { PHASE_COLOR, VIEW, day, needsHelp, phaseHue, phaseKey, phaseNames, useKaizenNames, peopleOf, viewOf } from "./kaizenUtil";
import { CATEGORY_COLORS } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";

const TOP = 8;        // a ranking of the projects in work
const GRID_TOP = 20;  // the grid: every brigadir, the first twenty leaders
const HEAT = CATEGORY_COLORS[6];
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };
// name · one cell per iteration · total · chevron; below sm the name takes a line of its own
const GRID = "grid items-center gap-x-3 gap-y-1.5 px-4 sm:px-5 grid-cols-[minmax(0,1fr)_44px_14px] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_64px_14px] sm:gap-4";

/** How many need help, in the tail of a row: red when anybody does. */
const Help = ({ n }) => (n ? <b className="font-semibold" style={{ color: "var(--status-bad)" }}>{n}</b> : <span style={{ color: "var(--text-4)" }}>—</span>);

const More = ({ open, n, onClick, T }) => (
  <div className="px-4 py-2.5 text-center" style={{ borderTop: "1px solid var(--border)" }}>
    <Button size="sm" variant="ghost" onClick={onClick}>{open ? T.an.less : fill(T.an.more, { n })}</Button>
  </div>
);

/**
 * «Tahlil» — every project in scope, iteration by iteration.
 *
 * The Kaizen app tells completed projects apart by WHO ran them and WHEN and by
 * nothing else (docs/kaizen.md), so the two pictures of the whole programme are
 * its size — each iteration's projects and the leaders who ran them, a row a
 * pick that narrows the page — and its people: brigadir, leader or shift against
 * the iterations, a cell the projects they ran in it. A cell is tinted by how
 * many; a dot marks one holding a project still in work (yellow) or in need of
 * help (red).
 * The projects in work keep their own three pictures — by phase, by person, by
 * missing artifact — once there are two of them: first while an iteration runs,
 * last between iterations.
 */
export default function Analysis({ scoped, live, pool, iterations, picked, iterationName, T, names, shiftName, onIteration, onPhase, onWho, onRan, onOwed }) {
  const { text, person } = useKaizenNames();
  const [by, setBy] = useState("leader");
  const [took, setTook] = useState("supervisor");
  const [all, setAll] = useState(false);
  const [allTook, setAllTook] = useState(false);
  if (!pool.length) return <EmptyState title={T.none} message="" showUploadLink={false} height="h-72" />;

  const keyOf = {
    leader: (p) => peopleOf(p.responsible).map((x) => x.uz), tracker: (p) => p.trackers.map((x) => x.uz),
    shift: (p) => (p.shift ? [p.shift] : []), supervisor: (p) => (p.supervisor ? [p.supervisor.uz] : []),
  };
  const groupsOf = (list, key) => {
    const m = new Map();
    for (const p of list) for (const k of keyOf[key](p)) m.set(k, [...(m.get(k) || []), p]);
    return [...m].map(([k, rows]) => ({ k, list: rows, help: rows.filter(needsHelp).length }))
      .sort((a, b) => b.help - a.help || b.list.length - a.list.length || a.k.localeCompare(b.k));
  };
  const short = (i) => `${i.starts_on.slice(0, 4)} · ${i.number}`;
  const whoName = (key, k) => (key === "shift" ? shiftName(k) : person(names[k]));
  const states = (list) => VIEW.map(({ key, color }) => ({ key, color, label: T.view[key], value: list.filter((p) => viewOf(p) === key).length }));

  // ── the iterations: every one the other filters leave, so a pick never empties its own card ──
  const its = iterations.map((i) => {
    const list = pool.filter((p) => p.iteration_id === i.id);
    return { i, id: `${i.id}`, list, leaders: new Set(list.flatMap(keyOf.leader)).size };
  });
  const topIt = Math.max(1, ...its.map((x) => x.list.length));

  // ── who ran them: a column per iteration in scope ──
  const cols = iterations.filter((i) => !picked.length || picked.includes(`${i.id}`));
  const tookOpts = ["supervisor", "leader", "shift"].filter((k) => scoped.some((p) => keyOf[k](p).length));
  const tookBy = tookOpts.includes(took) ? took : tookOpts[0];
  const ran = tookBy ? groupsOf(scoped, tookBy).map((g) => ({ ...g, cells: cols.map((i) => g.list.filter((p) => p.iteration_id === i.id)) }))
    .sort((a, b) => b.list.length - a.list.length || a.k.localeCompare(b.k)) : [];
  const topCell = Math.max(1, ...ran.flatMap((r) => r.cells.map((c) => c.length)));
  const strip = { gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` };
  // a cell's fill says how many; a dot on it that one of them needs help (red) or is still in work (yellow)
  const mark = (c) => (c.some(needsHelp) ? "#ef4444" : c.some((p) => p.status === "active") ? "#eab308" : null);
  const tone = (c) => (c.every((p) => viewOf(p) === "stopped") ? "#94a3b8" : HEAT);

  // ── the projects in work ──
  const phaseParts = (list) => PHASE_COLOR.map((color, i) => ({ key: i, label: T.phase[i], value: list.filter((p) => p.phase === i + 1).length, color }));
  const roads = [["main", 6], ["retail", 4]].map(([road, n]) => ({
    road, rows: Array.from({ length: n }, (_, i) => live.filter((p) => phaseKey(p) === `${road}:${i + 1}`)),
  })).filter((r) => r.rows.some((x) => x.length));
  const topPhase = Math.max(1, ...roads.flatMap((r) => r.rows.map((x) => x.length)));
  const byOpts = ["leader", "tracker", "shift"].filter((k) => live.some((p) => keyOf[k](p).length));
  const heldBy = byOpts.includes(by) ? by : byOpts[0];
  const people = heldBy ? groupsOf(live, heldBy) : [];
  const topWho = Math.max(1, ...people.map((x) => x.list.length));
  // what is owed (Retail Improvement asks for no artifacts)
  const owing = live.filter((p) => p.type !== "retail");
  const owed = new Map();
  for (const p of owing) for (const k of new Set(p.owes.map((o) => o.name.uz))) owed.set(k, (owed.get(k) || 0) + 1);
  const artifacts = [...owed].sort((a, b) => b[1] - a[1]).slice(0, TOP);

  const iterationsCard = (
    <section key="iterations" className="rounded-2xl overflow-hidden" style={card}>
      <SectionHead icon={CalendarRange} color={CATEGORY_COLORS[12]} title={T.an.iterations} flush />
      <RankHead stack title={T.f.iteration} figure={T.an.projects} tail={T.an.leaders} />
      <ul>
        {its.map(({ i, id, list, leaders }) => (
          <RankRow stack key={id} label={short(i)} title={iterationName(id)} note={`${day(i.starts_on)} – ${day(i.ends_on)}`}
            parts={states(list)} value={(100 * list.length) / topIt} valueText={list.length}
            tail={<span style={{ color: "var(--text-2)" }}>{leaders}</span>}
            pressed={picked.includes(id)} onClick={() => onIteration(id)} />
        ))}
      </ul>
      <div className="px-4 sm:px-5 py-2.5" style={{ borderTop: "1px solid var(--border)" }}>
        <SplitLegend parts={states(pool).filter((x) => x.value)} />
      </div>
    </section>
  );

  const tookCard = ran.length > 0 && (
    <section key="took" className="rounded-2xl overflow-hidden" style={card}>
      <SectionHead icon={Grid3x3} color={HEAT} title={T.an.took} flush
        right={tookOpts.length > 1 && <SegmentedToggle size="sm" value={tookBy} onChange={(v) => { setTook(v); setAllTook(false); }} options={tookOpts.map((k) => [k, T.f[k]])} />} />
      <div className={`${GRID} min-h-[48px] py-2`}>
        <h2 className="m-0 text-xs font-semibold uppercase tracking-[0.07em] truncate max-sm:col-span-3" style={{ color: "var(--text-3)" }}>{T.f[tookBy]}</h2>
        <span className="grid gap-1" style={strip}>
          {cols.map((i) => (
            <span key={i.id} className="text-[11px] sm:text-xs text-center tabular-nums truncate" style={{ color: "var(--text-3)" }} title={iterationName(`${i.id}`)}>
              <span className="sm:hidden">{`${i.starts_on.slice(2, 4)}·${i.number}`}</span>
              <span className="max-sm:hidden">{short(i)}</span>
            </span>
          ))}
        </span>
        <span className="text-[11px] sm:text-xs text-right" style={{ color: "var(--text-3)" }}>{T.an.total}</span>
        <span />
      </div>
      <ul>
        {(allTook ? ran : ran.slice(0, GRID_TOP)).map(({ k, list, cells }) => (
          <li key={k}>
            <button type="button" onClick={() => onRan(tookBy, k)} title={whoName(tookBy, k)}
              className={`${GRID} w-full min-h-[52px] py-2 max-sm:py-2.5 text-left rounded-none outline-none hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]`}
              style={{ borderTop: "1px solid var(--border)" }}>
              <span className="flex items-center gap-2.5 min-w-0 max-sm:col-span-3">
                {tookBy !== "shift" && <Face who={names[k]} size={28} />}
                <span className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{whoName(tookBy, k)}</span>
              </span>
              <span className="grid gap-1" style={strip}>
                {cells.map((c, n) => (
                  <span key={cols[n].id} title={`${iterationName(`${cols[n].id}`)}: ${fill(T.projects, { n: c.length })}`}
                    className="relative h-7 rounded-md flex items-center justify-center text-xs font-semibold tabular-nums"
                    style={c.length
                      // one iteration in scope: its lone cell is a bar, as long as the row's share of the top
                      ? { color: "var(--text-1)", background: `color-mix(in srgb, ${tone(c)} ${Math.round(14 + (36 * c.length) / topCell)}%, transparent)`, width: cols.length === 1 ? `${Math.max(10, (100 * c.length) / topCell)}%` : undefined }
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
      {ran.length > GRID_TOP && <More open={allTook} n={ran.length} onClick={() => setAllTook((v) => !v)} T={T} />}
    </section>
  );

  // one project is not a distribution: it shows above as a yellow sliver and a red cell
  const flight = live.length > 1 && (
    <div key="flight" className="space-y-4">
      <h2 className="px-1 pt-1 flex items-baseline gap-2 text-xs font-semibold uppercase tracking-[0.07em]" style={{ color: "var(--text-3)" }}>
        {T.view.active}<span className="text-sm tabular-nums normal-case tracking-normal" style={{ color: "var(--text-1)" }}>{live.length}</span>
      </h2>
      <section className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={Milestone} color={CATEGORY_COLORS[8]} title={T.an.phases} flush />
        {roads.map(({ road, rows }) => (
          <div key={road}>
            <RankHead stack title={road === "retail" ? T.type.retail : T.an.phase} figure={T.an.projects} tail={T.helpTitle} />
            <ul>
              {rows.map((list, i) => (
                <RankRow stack key={i} label={`${i + 1}. ${phaseNames(road, T)[i]}`} color={list.length ? phaseHue(i + 1) : "transparent"} value={(100 * list.length) / topPhase}
                  valueText={list.length} tail={<Help n={list.filter(needsHelp).length} />}
                  onClick={list.length ? () => onPhase(`${road}:${i + 1}`) : undefined} />
              ))}
            </ul>
          </div>
        ))}
      </section>

      {people.length > 0 && (
        <section className="rounded-2xl overflow-hidden" style={card}>
          <SectionHead icon={Users} color={CATEGORY_COLORS[2]} title={T.an.people} flush
            right={byOpts.length > 1 && <SegmentedToggle size="sm" value={heldBy} onChange={(v) => { setBy(v); setAll(false); }} options={byOpts.map((k) => [k, T.f[k]])} />} />
          <RankHead stack title={T.f[heldBy]} figure={T.an.projects} tail={T.helpTitle} />
          <ul>
            {(all ? people : people.slice(0, TOP)).map(({ k, list, help }) => (
              <RankRow stack key={k} lead={heldBy === "shift" ? undefined : <Face who={names[k]} size={28} />} label={whoName(heldBy, k)} title={whoName(heldBy, k)}
                parts={phaseParts(list)} value={(100 * list.length) / topWho} valueText={list.length} tail={<Help n={help} />}
                onClick={() => onWho(heldBy, k)} />
            ))}
          </ul>
          {people.length > TOP && <More open={all} n={people.length} onClick={() => setAll((v) => !v)} T={T} />}
        </section>
      )}

      {artifacts.length > 0 && (
        <section className="rounded-2xl overflow-hidden" style={card}>
          <SectionHead icon={FileWarning} color={CATEGORY_COLORS[4]} title={T.an.owed} flush />
          <RankHead stack title={T.an.artifact} figure={T.an.projects} tail={T.an.share} />
          <ul>
            {artifacts.map(([k, n]) => (
              <RankRow stack key={k} label={text(names[`owed:${k}`])} title={text(names[`owed:${k}`])} value={(100 * n) / artifacts[0][1]} color={CATEGORY_COLORS[4]}
                valueText={n} tail={<span style={{ color: "var(--text-3)" }}>{Math.round((100 * n) / owing.length)}%</span>} onClick={() => onOwed(k)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  // an iteration under way: its projects' standing comes before the people; between iterations, after
  const running = iterations.some((i) => i.state !== "ended");
  return <div className="space-y-4">{running ? [iterationsCard, flight, tookCard] : [iterationsCard, tookCard, flight]}</div>;
}
