import { List } from "lucide-react";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import StatTile from "../ui/StatTile";
import { Meter, SplitBar, SplitLegend } from "../ui/Meter";
import { useLang } from "../../context/LangContext";
import { ITERATION_DOT, ITERATION_INK, OUTCOMES, PHASE_COLOR, VIEW, avgProgress, day, iterationState, periodOf, shareOf, stateOf, twoDigits, viewOf, yearOf } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

const span = (i) => `${day(i.starts_on)} – ${day(i.ends_on)}`;
const statesOf = (list, T) => VIEW.map(({ key, color }) => ({ key, color, label: T.view[key], value: list.filter((p) => viewOf(p) === key).length }));

/** Where an iteration stands, as one quiet mark: under way is the only one in colour. */
function State({ of, T }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap" style={{ color: ITERATION_INK[of] }}>
      <span aria-hidden className="w-[7px] h-[7px] rounded-full" style={{ background: ITERATION_DOT[of], boxShadow: of === "upcoming" ? "inset 0 0 0 1.5px var(--text-4)" : undefined }} />
      {T.cycle.state[of]}
    </span>
  );
}

/**
 * «Ishlab chiqarishni yaxshilash sikli» — the cycle as the Kaizen app lays it
 * out: its iterations year by year, the newest year first, each a card that
 * opens its projects; «Barcha loyihalar» opens every project in one list.
 */
export function IterationIndex({ iterations, projects, today, onOpen, T }) {
  const { t } = useLang();
  if (!iterations.length && !projects.length) return <EmptyState title={T.cycle.none} message="" showUploadLink={false} height="h-72" />;
  const years = [...new Set(iterations.map(yearOf))].sort((a, b) => b.localeCompare(a));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="m-0 flex-1 min-w-[15rem] text-sm" style={{ color: "var(--text-3)" }}>{T.cycle.sub}</p>
        <Button size="lg" variant="secondary" icon={<List size={15} />} onClick={() => onOpen("all")}>{T.cycle.all}</Button>
      </div>

      {years.map((year) => {
        const its = iterations.filter((i) => yearOf(i) === year).sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || String(a.starts_on).localeCompare(String(b.starts_on)));
        return (
          <section key={year} aria-label={year}>
            <h2 className="m-0 mb-2.5 px-1 flex items-baseline gap-2.5">
              <span className="text-[17px] font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{year}</span>
              <span className="text-xs font-normal" style={{ color: "var(--text-3)" }}>{fill(T.cycle.itersN, { n: its.length })}</span>
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {its.map((i) => {
                const list = projects.filter((p) => p.iteration_id === i.id);
                return (
                  <li key={i.id} className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)" }}>
                    <button type="button" onClick={() => onOpen(`${i.id}`)}
                      className="w-full h-full text-left rounded-2xl px-5 py-4 flex flex-col gap-3.5 hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]" style={{ border: "1px solid var(--border)" }}>
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--brand-text)" }}>{fill(T.cycle.iterNo, { n: twoDigits(i.number) })}</span>
                          <span className="block mt-1 truncate text-[17px] font-semibold leading-tight" style={{ color: "var(--text-1)" }}>{periodOf(i, t) || span(i)}</span>
                        </span>
                        <span className="flex-shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums whitespace-nowrap" style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
                          {fill(T.cycle.projectsN, { n: list.length })}
                        </span>
                      </span>
                      <SplitBar parts={statesOf(list, T)} height={6} />
                      <span className="flex items-center justify-between gap-3">
                        <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{span(i)}</span>
                        <State of={iterationState(i, today)} T={T} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <p className="m-0 px-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" style={{ color: "var(--text-3)" }}>
        {fill(T.cycle.total, { n: projects.length })}
        <Button size="sm" variant="ghost" onClick={() => onOpen("all")}>{T.cycle.all}</Button>
      </p>
    </div>
  );
}

/**
 * The head of one iteration's page (or of «Barcha loyihalar», `iteration`
 * absent): what it is and when (the way back is the app bar's), then its projects as two
 * figures — all of them split by status, and the ones in work with how far
 * along they are. With none in work (an iteration that ended) the second
 * figure is how the completed ones closed: «completed» is not «done well», a
 * cycle's project completes when its time runs out. `list` follows the page's
 * scope filters, never the status switch or the search of the table under it.
 */
export function IterationHead({ iteration, list, today, T }) {
  const { t } = useLang();
  const live = list.filter((p) => p.status === "active");
  const avg = avgProgress(live);
  const states = statesOf(list, T);
  const stands = PHASE_COLOR.map((color, i) => ({ key: i, label: T.phase[i], value: live.filter((p) => p.phase === i + 1).length, color })).filter((x) => x.value);
  const done = list.filter((p) => p.status === "completed");
  const closed = OUTCOMES.map((o) => ({ key: o.key, color: o.color, label: T.outcome[o.key], value: done.filter((p) => stateOf(p) === o.key).length })).filter((x) => x.value);
  return (
    <div className="space-y-4">
      <div className="px-1">
        <div className="min-w-0">
          <h2 className="m-0 text-[17px] sm:text-lg font-semibold leading-tight" style={{ color: "var(--text-1)" }}>
            {iteration ? [fill(T.cycle.iterNo, { n: twoDigits(iteration.number) }), periodOf(iteration, t)].filter(Boolean).join(" · ") : T.cycle.all}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: "var(--text-3)" }}>
            {iteration ? (
              <>
                <span className="tabular-nums">{span(iteration)}</span>
                <State of={iterationState(iteration, today)} T={T} />
              </>
            ) : T.cycle.allSub}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <StatTile label={T.an.projects} value={list.length}>
          {list.length > 0 && <div className="space-y-2.5 pt-1"><SplitBar parts={states} height={8} /><SplitLegend parts={states.filter((x) => x.value)} /></div>}
        </StatTile>
        {live.length > 0 ? (
          <StatTile label={T.panel.active} value={live.length}>
            <div className="space-y-3 pt-1">
              {avg != null && (
                <div>
                  <div className="flex items-baseline justify-between gap-3 mb-1.5 text-xs" style={{ color: "var(--text-3)" }}>
                    <span className="truncate">{T.panel.avg}</span>
                    <b className="text-[13px] font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{avg}%</b>
                  </div>
                  <Meter value={avg} height={8} label={`${T.panel.avg}: ${avg}%`} />
                </div>
              )}
              {stands.length > 0 && <div className="space-y-2"><SplitBar parts={stands} height={8} /><SplitLegend parts={stands} /></div>}
            </div>
          </StatTile>
        ) : (
          <StatTile label={T.panel.done} value={done.length} ink={done.length ? undefined : "var(--text-3)"} unit={list.length ? `${shareOf(done.length, list.length)}%` : undefined}>
            {closed.length > 0 && <div className="space-y-2.5 pt-1"><SplitBar parts={closed} height={8} /><SplitLegend parts={closed} /></div>}
          </StatTile>
        )}
      </div>
    </div>
  );
}
