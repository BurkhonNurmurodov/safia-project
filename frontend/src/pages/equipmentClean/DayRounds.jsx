// «Nazorat» · the day as its ROUNDS (2026-12-16). A machine is photographed
// three times a shift, so a manager reads the day the way the floor lives it —
// round by round, like a departure board: each shift a row, each round a
// column with its window, how many machines came back clean of those it was
// owed, one bar split by how they stand now, and the one thing to know (open
// until when, opens at, how many not sent, sent back). A round is a button:
// it narrows the machine list below to that shift and round. Read off each
// slot's `live` (`equipment_clean_day.round_live`); a slot the day owed
// nothing (`off`) and a round it did not owe (`skip`) are counted nowhere.
import { useMemo } from "react";
import { SplitBar } from "../../components/ui/Meter";
import { fill } from "./ecText";
import { STATUS } from "./ecUtil";

// the bar reads like a progress bar: clean grows from the left
const BAR = ["clean", "pending", "unclear", "dirty", "late", "todo", "wait", "broken"];

function roundCells(items, shifts) {
  const n = Math.max(1, ...items.map((i) => i.live?.length || 0));
  return shifts.map((s) => ({
    shift: s,
    rounds: Array.from({ length: n }, (_, k) => {
      const c = { round: k + 1, owed: 0, by: {}, wins: new Set() };
      for (const i of items) {
        const st = i.shift === s && i.status !== "off" ? i.live?.[k] : null;
        if (!st || st === "skip") continue;
        c.owed += 1;
        c.by[st] = (c.by[st] || 0) + 1;
        const w = i.windows?.[k];
        c.wins.add(w ? `${w[0]}–${w[1]}` : "");
      }
      c.win = c.wins.size === 1 ? [...c.wins][0] : "";
      return c;
    }),
  }));
}

// the one line a round is read for, most pressing first
function lineOf(c, D, T) {
  const b = c.by;
  const [a, z] = c.win ? c.win.split("–") : ["", ""];
  if (!c.owed) return { text: D.none, ink: "var(--text-3)" };
  if (b.todo) return { text: z ? fill(D.open, { t: z }) : T.status.todo, ink: "var(--text-1)" };
  if (b.wait === c.owed) return { text: a ? fill(D.opens, { t: a }) : T.status.wait, ink: "var(--text-3)" };
  if (b.late) return { text: fill(D.late, { n: b.late }), ink: STATUS.late.ink };
  const back = (b.dirty || 0) + (b.unclear || 0);
  if (back) return { text: fill(D.back, { n: back }), ink: b.dirty ? STATUS.dirty.ink : STATUS.unclear.ink };
  if (b.pending) return { text: fill(D.checking, { n: b.pending }), ink: STATUS.pending.ink };
  if (b.wait) return { text: a ? fill(D.opens, { t: a }) : T.status.wait, ink: "var(--text-3)" };
  return { text: D.allClean, ink: "var(--status-ok)" };
}

export default function DayRounds({ items, shifts, isToday, pick, onPick, T }) {
  const D = T.dz;
  const rows = useMemo(() => roundCells(items, shifts), [items, shifts]);
  const owed = rows.reduce((a, r) => a + r.rounds.reduce((x, c) => x + c.owed, 0), 0);
  const clean = rows.reduce((a, r) => a + r.rounds.reduce((x, c) => x + (c.by.clean || 0), 0), 0);
  const n = rows[0]?.rounds.length || 0;
  return (
    <section className="rounded-2xl p-4 md:p-5 min-w-0 h-full flex flex-col" aria-label={isToday ? D.rounds : D.roundsPast}
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{isToday ? D.rounds : D.roundsPast}</div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[26px] leading-7 font-bold tabular-nums"
            style={{ color: owed && clean === owed ? "var(--status-ok)" : "var(--text-1)" }}>{owed ? clean : "—"}</span>
          {owed > 0 && <span className="text-[13px] tabular-nums" style={{ color: "var(--text-3)" }}>/ {owed} {D.cleanOf}</span>}
        </div>
      </div>
      {/* a phone heads each shift's rounds with its name; sm+ gives the names a column */}
      <div className="mt-3 grid gap-x-2 gap-y-1 items-stretch [grid-template-columns:repeat(var(--n),minmax(0,1fr))] sm:[grid-template-columns:minmax(0,4.5rem)_repeat(var(--n),minmax(0,1fr))]"
        style={{ "--n": n }}>
        <span aria-hidden className="max-sm:hidden" />
        {rows[0]?.rounds.map((c) => (
          <span key={c.round} className="px-2.5 text-[11px] font-medium" style={{ color: "var(--text-3)" }}>{fill(T.roundN, { i: c.round })}</span>
        ))}
        {rows.map((r) => (
          <Row key={r.shift} r={r} pick={pick} onPick={onPick} T={T} D={D} />
        ))}
      </div>
    </section>
  );
}

function Row({ r, pick, onPick, T, D }) {
  return (
    <>
      <span className="max-sm:col-span-full max-sm:mt-2 max-sm:px-2.5 sm:self-center text-[12px] font-medium whitespace-nowrap" style={{ color: "var(--text-2)" }}>{fill(T.shiftN, { s: r.shift })}</span>
      {r.rounds.map((c) => {
        const on = pick?.shift === r.shift && pick?.round === c.round;
        const line = lineOf(c, D, T);
        // a round not open yet is the empty part of the track, never a grey fill
        const parts = BAR.map((k) => ({ key: k, label: T.status[k], value: c.by[k] || 0, color: k === "wait" ? "transparent" : STATUS[k].fill }));
        const name = fill(D.pick, { s: r.shift, r: c.round });
        const body = (
          <>
            <span className="block text-[11px] tabular-nums truncate h-4" style={{ color: "var(--text-3)" }}>{c.win}</span>
            <span className="mt-0.5 flex items-baseline gap-1">
              <b className="text-[20px] leading-6 font-semibold tabular-nums" style={{ color: c.owed ? "var(--text-1)" : "var(--text-4)" }}>
                {c.owed ? c.by.clean || 0 : "—"}
              </b>
              {c.owed > 0 && <span className="text-[12px] tabular-nums" style={{ color: "var(--text-3)" }}>/ {c.owed}</span>}
            </span>
            <span className="mt-1.5 block">
              {c.owed ? <SplitBar parts={parts} height={6} /> : <span className="block h-[6px] rounded-full" style={{ background: "var(--bg-inner)" }} />}
            </span>
            <span className="mt-1.5 text-[11px] leading-4 min-h-8 line-clamp-2 font-medium" style={{ color: line.ink }} title={line.text}>{line.text}</span>
          </>
        );
        const cls = "min-w-0 text-left rounded-xl px-2.5 py-2";
        if (!c.owed) return <span key={c.round} className={cls}>{body}</span>;
        return (
          <button key={c.round} type="button" aria-pressed={on} aria-label={`${name}: ${c.by.clean || 0} / ${c.owed} · ${line.text}`}
            onClick={() => onPick(on ? null : { shift: r.shift, round: c.round })}
            className={`${cls} hover:bg-[var(--bg-inner)]`}
            style={on ? { background: "var(--bg-inner)", boxShadow: "inset 0 0 0 1.5px var(--brand)" } : undefined}>
            {body}
          </button>
        );
      })}
    </>
  );
}
