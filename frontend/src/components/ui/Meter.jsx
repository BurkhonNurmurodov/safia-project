import { ChevronRight } from "lucide-react";

/**
 * The small bars a figure carries so it reads without arithmetic — one file,
 * so a rate, a split and a give-and-take are drawn the same way on every page
 * («Odam soni»'s three pages are the first callers).
 *
 *   Meter      a rate against its target: the fill is the figure, the tick the
 *              line it is judged by (a KPI card's `children`, a table cell)
 *   SplitBar   ONE whole divided into its parts, with SplitLegend naming them
 *              and printing their numbers — the answer to a row of chips
 *   FigureList the two or three rows behind a headline count («who») — a name
 *              and its figure per line, inside a KPI card
 *   RankRow    one row of a RANKING card: its name, a bar against the list's
 *              own top, its figure and a quiet note — the whole row a button
 *              that opens what it ranks («Auditlar», «Nuqsonlar» · «Tahlil»),
 *              or a still row when it opens nothing (no `onClick`); with a
 *              `tail` column and a `note` line under the name it is headed by
 *              RankHead («Tibbiy ko'rik» · «Tahlil»)
 *
 * All presentational: labels and colours come from the caller. A FILL takes a
 * raw hue (a bar is not text); INK on the card takes a `--status-*` /
 * `--text-*` token, which holds AA on both themes where a 500 shade does not.
 */

// `value` and `target` are whole percents (0–100). `targetLabel` names the
// tick under the bar — a line nobody named is a line nobody can read.
export function Meter({ value, target, targetLabel, color = "var(--brand)", height = 6, label }) {
  const w = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div role="img" aria-label={label}>
      <div className="relative rounded-full" style={{ height, background: "var(--bg-inner)" }}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${w}%`, background: color }} />
        {target != null && (
          <div aria-hidden className="absolute w-[2px] rounded-sm"
            style={{ left: `calc(${target}% - 1px)`, top: -3, bottom: -3, background: "var(--text-2)" }} />
        )}
      </div>
      {target != null && targetLabel && (
        <div aria-hidden className="relative h-3 mt-1.5 text-[10px] leading-none tabular-nums" style={{ color: "var(--text-3)" }}>
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `min(${target}%, calc(100% - 1.5em))` }}>{targetLabel}</span>
        </div>
      )}
    </div>
  );
}

// parts: [{ key, label, value, color, text? }] — `text` is what the legend and
// the hover print for the part when it is not the bare number.
export function SplitBar({ parts, height = 6, label }) {
  const live = parts.filter((p) => p.value > 0);
  return (
    <div className="flex gap-[2px] rounded-full overflow-hidden" style={{ height, background: "var(--bg-inner)" }}
      role="img" aria-label={label ?? live.map((p) => `${p.label} ${p.text ?? p.value}`).join(", ")}>
      {live.map((p) => (
        <div key={p.key} title={`${p.label}: ${p.text ?? p.value}`}
          style={{ flex: `${p.value} 1 0%`, minWidth: 2, background: p.color }} />
      ))}
    </div>
  );
}

// The parts by name, each with its number. `sub` on a part is a muted note
// after its number («46 on leave»): a part of a part, said in words.
// `onPick(key)` makes every part a BUTTON that narrows the page to it (the
// «Uskunalar» condition card, 2026-12-05): `picked` is the key in force
// (`aria-pressed`, tinted), `pickTitle(part)` its hover / screen-reader words;
// a part counting 0 stays listed but cannot be picked (the picked one can
// always be pressed again, to let go of it).
// `size="lg"` makes the numbers the headline (the «Hub vazifalari» due strip,
// 2026-12-10): each part a big figure over its name, `ink` its colour.
export function SplitLegend({ parts, className = "", onPick, picked, pickTitle, size = "sm" }) {
  const lg = size === "lg";
  return (
    <div className={`flex flex-wrap ${lg ? "items-start gap-x-4 gap-y-2" : "items-center gap-x-3 gap-y-0.5 text-[11px]"} ${className}`} style={{ color: "var(--text-3)" }}>
      {parts.map((p) => {
        // An item breaks after its name or its number before it runs out of a
        // narrow card (a phone's half-width tile) — never through either.
        const body = lg ? (
          <>
            <b className="text-2xl font-semibold tabular-nums leading-none" style={{ color: p.ink ?? "var(--text-1)" }}>{p.text ?? p.value}</b>
            <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span aria-hidden className="w-2 h-2 rounded-[2px] flex-shrink-0" style={{ background: p.color }} />
              {p.label}
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span aria-hidden className="w-2 h-2 rounded-[2px] flex-shrink-0" style={{ background: p.color }} />
              <span className="truncate">{p.label}</span>
            </span>
            <b className="font-semibold tabular-nums whitespace-nowrap" style={{ color: "var(--text-1)" }}>{p.text ?? p.value}</b>
            {p.sub && <span className="whitespace-nowrap">{p.sub}</span>}
          </>
        );
        const shape = lg ? "flex flex-col items-start gap-2 min-w-[88px]" : "inline-flex flex-wrap items-center gap-x-1.5 min-w-0";
        if (!onPick) return <span key={p.key} className={shape}>{body}</span>;
        const on = picked === p.key;
        return (
          <button key={p.key} type="button" onClick={() => onPick(p.key)} disabled={!p.value && !on}
            aria-pressed={on} title={pickTitle?.(p)}
            className={`${shape} ${lg ? "rounded-lg px-2 py-1.5 -mx-2" : "min-h-[26px] rounded-md px-1.5 -mx-1.5"} text-left hover:bg-[var(--bg-inner)] disabled:opacity-60 disabled:cursor-default disabled:hover:bg-transparent`}
            style={on ? { background: "var(--bg-inner)", boxShadow: "inset 0 0 0 1px var(--border)" } : undefined}>
            {body}
          </button>
        );
      })}
    </div>
  );
}

// rows: [{ key, label, title?, value, color? }] — at most three or four; an
// empty list prints `empty` on one line so the card keeps its height.
export function FigureList({ rows, empty }) {
  if (!rows.length) {
    return empty ? <div className="text-[11px]" style={{ color: "var(--text-3)" }}>{empty}</div> : null;
  }
  return (
    <div className="space-y-0.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-baseline justify-between gap-3 text-[11px]">
          <span className="truncate min-w-0" style={{ color: "var(--text-2)" }} title={r.title || undefined}>{r.label}</span>
          <span className="font-semibold tabular-nums flex-shrink-0" style={{ color: r.color || "var(--text-1)" }}>{r.value}</span>
        </div>
      ))}
    </div>
  );
}

// One row of a ranking (an <li> — put it in a <ul>): `value` is the bar's
// fill in percent of the LIST's top, `valueText` the figure printed, `sub` a
// muted note beside it (hidden below sm). The row is a button: a ranking is
// read to open what it ranks. `pressed` (true / false) makes it a PICK instead
// of a door — `aria-pressed`, the picked row tinted, no chevron — for a list
// whose pick fills a pane beside it («Auditlar»' brigadirs, 2026-12-05).
// `stack` gives the label a line of its own below sm, the bar and the figure
// under it — for names that must read whole on a phone (2026-12-10, what the AI
// found on «Uskunalar tozaligi»); sm+ is unchanged.
// The columns of a ranking with a `tail` — name · bar · figure · tail ·
// chevron — fixed widths, so every row (each its own grid) and `RankHead`
// above them line up.
const TAIL_GRID = "grid-cols-[minmax(0,1fr)_44px_44px_56px_14px] gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_64px_92px_14px] sm:gap-4";
// …and with `stack`: below sm the name takes a line of its own, the bar, the
// figure and the tail under it (sm+ is TAIL_GRID's). `RankHead stack` matches.
const STACK_GRID = "grid-cols-[minmax(0,1fr)_64px_64px_14px] gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_64px_92px_14px] sm:gap-4";

// `diverge` ({ left, right, leftColor, rightColor }) draws the bar around a
// CENTRE tick instead of from the left edge: `left` grows leftward from it,
// `right` rightward, each in percent of the list's own top — a figure that is
// a give-and-take around a line (work taken away · work added around SAP's plan
// on «Reja o'zgarishlari», 2026-12-24). `value` and `color` are then unused.
export function RankRow({ label, title, value, valueText, sub, color, onClick, pressed, stack = false, note, tail, lead, parts, diverge }) {
  const pick = pressed !== undefined;
  // no `onClick` and no `pressed`: a row that only READS — no button, no chevron
  // (what the AI found on «Uskunalar tozaligi» · «Tahlil», which opens nothing)
  const still = !onClick && !pick;
  const Row = still ? "div" : "button";
  // `tail` (a node, the caller's own ink) is a column of its own after the
  // figure, headed by `RankHead`; `lead` a node before the name (a person's
  // avatar) and `parts` a SplitBar in place of the one-hue bar, `value` its
  // length («Kaizen loyihalari» · «Tahlil», 2026-12-24); `note` a muted line under the name — the
  // «Tibbiy ko'rik» · «Tahlil» ranking (2026-12-21): «4 yacheyka» under a
  // brigadir, the days without a check in the tail. Without them the row is
  // the one above, unchanged.
  if (tail !== undefined || note !== undefined) {
    return (
      <li>
        <Row type={still ? undefined : "button"} onClick={onClick} title={title} aria-pressed={pick ? !!pressed : undefined}
          className={`w-full grid ${stack ? STACK_GRID : TAIL_GRID} items-center px-4 sm:px-5 min-h-[52px] py-2 ${stack ? "max-sm:py-2.5" : ""} text-left rounded-none outline-none ${still ? "" : "hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]"}`}
          style={{ borderTop: "1px solid var(--border)", ...(pressed ? { background: "var(--bg-inner)", boxShadow: "inset 3px 0 0 var(--brand)" } : null) }}>
          <span className={`flex items-center gap-2.5 min-w-0 ${stack ? "max-sm:col-span-4" : ""}`}>
            {lead}
            <span className="flex flex-col gap-0.5 min-w-0">
              <span className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{label}</span>
              {note && <span className="truncate text-xs" style={{ color: "var(--text-3)" }}>{note}</span>}
            </span>
          </span>
          <span aria-hidden className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-inner)" }}>
            {parts ? (
              <span className="block h-full" style={{ width: `${Math.max(4, Math.min(100, value || 0))}%` }}><SplitBar parts={parts} height={6} /></span>
            ) : (
              <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value || 0))}%`, background: color }} />
            )}
          </span>
          <span className="text-sm font-semibold tabular-nums text-right whitespace-nowrap" style={{ color: "var(--text-1)" }}>{valueText}</span>
          <span className="text-sm tabular-nums text-right whitespace-nowrap">{tail}</span>
          {!pick && !still ? <ChevronRight size={14} className="flex-shrink-0" style={{ color: "var(--text-4)" }} /> : <span />}
        </Row>
      </li>
    );
  }
  return (
    <li>
      <Row type={still ? undefined : "button"} onClick={onClick} title={title} aria-pressed={pick ? !!pressed : undefined}
        className={`w-full grid ${stack ? "grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 sm:gap-4" : "grid-cols-[minmax(0,1fr)_minmax(56px,30%)_auto] gap-4"} sm:grid-cols-[minmax(0,1fr)_minmax(72px,28%)_172px] items-center px-4 py-2.5 text-left rounded-none outline-none ${still ? "" : "hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]"}`}
        style={{ borderTop: "1px solid var(--border)", ...(pressed ? { background: "var(--bg-inner)", boxShadow: "inset 3px 0 0 var(--brand)" } : null) }}>
        <span className={`truncate text-sm min-w-0 ${stack ? "max-sm:col-span-2" : ""}`} style={{ color: "var(--text-1)" }}>{label}</span>
        {diverge ? (
          <span aria-hidden className="flex items-center h-3">
            <span className="flex-1 h-1.5 flex justify-end rounded-l-full overflow-hidden" style={{ background: "var(--bg-inner)" }}>
              {diverge.left > 0 && <span className="h-full rounded-l-full" style={{ width: `${Math.max(3, Math.min(100, diverge.left))}%`, background: diverge.leftColor }} />}
            </span>
            <span className="w-[2px] h-3 rounded-sm flex-shrink-0" style={{ background: "var(--text-3)" }} />
            <span className="flex-1 h-1.5 rounded-r-full overflow-hidden" style={{ background: "var(--bg-inner)" }}>
              {diverge.right > 0 && <span className="block h-full rounded-r-full" style={{ width: `${Math.max(3, Math.min(100, diverge.right))}%`, background: diverge.rightColor }} />}
            </span>
          </span>
        ) : (
          <span aria-hidden className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-inner)" }}>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: color }} />
          </span>
        )}
        <span className="flex items-center justify-end gap-2 whitespace-nowrap">
          <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{valueText}</span>
          {sub && <span className="hidden sm:inline text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{sub}</span>}
          {!pick && !still && <ChevronRight size={14} className="flex-shrink-0" style={{ color: "var(--text-4)" }} />}
        </span>
      </Row>
    </li>
  );
}

// The head of a ranking whose rows carry a `tail`: its title (what is ranked,
// small capitals) over the names, then each column's name over that column —
// `bar` over the bars, `tail` over the tails. Not an <li>: put it above the <ul>.
export function RankHead({ title, bar, figure, tail, stack = false }) {
  const lbl = "text-[11px] sm:text-xs leading-tight min-w-0";
  return (
    <div className={`grid ${stack ? STACK_GRID : TAIL_GRID} items-center px-4 sm:px-5 min-h-[48px] py-2`}>
      <h2 className="m-0 text-xs font-semibold uppercase tracking-[0.07em] truncate" style={{ color: "var(--text-3)" }}>{title}</h2>
      <span className={`${lbl} ${stack ? "max-sm:hidden" : "max-sm:invisible"} truncate`} style={{ color: "var(--text-3)" }}>{bar}</span>
      <span className={`${lbl} text-right truncate`} style={{ color: "var(--text-3)" }}>{figure}</span>
      <span className={`${lbl} text-right`} style={{ color: "var(--text-3)" }}>{tail}</span>
      <span />
    </div>
  );
}
