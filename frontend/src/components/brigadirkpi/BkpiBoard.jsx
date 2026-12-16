// «Brigadirlar KPI» — the board, built as «Liderlar KPI»'s is (2026-12-16, the
// operator: «rebuild the page making it look like Leaders' KPI»). Top to
// bottom: one muted line of what the month is and the rules behind «Qanday
// hisoblanadi?», the podium of the three best places, four equal tiles on how
// the team is doing (BkpiHero), then the ranking — the place and its move since
// the month before, the brigadir, a verdict per counted criterion, the result
// as a bar — whose rows open in place onto the criteria's gauges (BkpiPanel).
//
// A result is the criteria passed × 25% (the operator's rule of 2026-12-16);
// the place is the server's, among every brigadir of the month whatever the
// filters keep (`brigadirs_kpi._place`). The month before is compared only
// where it measured the same criteria the same way (`comparableMonths`).
// Every figure is the board payload's own; the page only reads verdicts,
// counts rows and orders what it shows.
import { Fragment, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import TableCard, { Th } from "../ui/DataTable";
import { useTheme } from "../../context/ThemeContext";
import useElementWidth from "../../hooks/useElementWidth";
import { fill } from "../../pages/brigadirsKpiText";
import { BoardPodium } from "../kpi/BoardHero";
import { Delta, RankBadge, RulesButton, TotalBar } from "../kpi/KpiBits";
import { medalOf } from "../kpi/kpiUtil";
import { BkpiTiles, BrigAvatar, GateCell } from "./BkpiHero";
import BkpiPanel from "./BkpiPanel";
import { brigadirView } from "./bkpiView";
import { GATES, comparableMonths, groupOf, liveGates, ruleTextOf } from "./bkpiUtil";

// The place since the month before: «=» held, a brigadir it did not have «yangi».
function Move({ d, T }) {
  if (d === undefined) return null;
  if (d === null) return <span className="text-[10.5px]" style={{ color: "var(--text-3)" }} title={T.bdNewHint}>{T.bdNew}</span>;
  return <Delta d={d} title={T.bdVsPrev} />;
}

// A brigadir who is not a unit on the platform, said beside their name.
function VerifixTag({ T }) {
  return (
    <span className="text-[11px] px-1.5 py-0.5 rounded-md flex-shrink-0" title={T.srcVerifixHint}
      style={{ background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border)" }}>
      {T.srcVerifix}
    </span>
  );
}

const W = { rank: 60, rankMoves: 92, shift: 96, gate: 128, total: 150, chev: 48, name: 240 };

export default function BkpiBoard({ T, tl, data, rows, prev, sort, onSort, onOpen, onRules, photoVers }) {
  const { theme } = useTheme();
  const [openKeys, setOpenKeys] = useState(() => new Set());
  const [zone, setZone] = useState(null);       // «all» · «none» — a pressed zone tile
  const [place, setPlace] = useState(null);     // a podium step several brigadirs share, pressed
  const [scrollRef, vw] = useElementWidth("client");
  const live = useMemo(() => liveGates(data), [data]);
  const all = useMemo(() => data?.rows || [], [data]);

  // The month before, only where it measured the same criteria the same way.
  const hist = useMemo(() => (comparableMonths(prev, data) ? new Map(prev.rows.map((r) => [r.key, r])) : null), [prev, data]);
  const moves = useMemo(() => (hist ? new Map(all.map((x) => {
    const p = hist.get(x.key);
    return [x.key, p ? p.rank - x.rank : null];
  })) : null), [hist, all]);

  const counts = useMemo(() => {
    const c = { all: 0, some: 0, none: 0, nodata: 0 };
    for (const x of all) c[groupOf(x, live)] += 1;
    return c;
  }, [all, live]);
  const shown = rows.filter((x) => (!zone || groupOf(x, live) === zone) && (place == null || x.rank === place));

  // A criterion the platform does not count yet reads «no», so the best result
  // reachable today is the counted ones' share — named, never typed.
  const missing = GATES.filter((k) => !live.includes(k));
  const maxLine = missing.length
    ? fill(T.sumMaxNow, { kpis: missing.map((k) => T.kpi[k]).join(", "), max: `${Math.round((live.length / GATES.length) * 100)}%` })
    : null;
  const meta = [data?.state === "open" && T.notOver, maxLine].filter(Boolean);

  const toggle = (key) => setOpenKeys((s) => {
    const next = new Set(s);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  // A podium card opens its row in the ranking and brings it into view; a row
  // the search or a zone has hidden opens its working instead.
  const pick = (x) => {
    if (!shown.some((r) => r.key === x.key)) { onOpen(x, live[0] || "turnover"); return; }
    setOpenKeys((s) => new Set(s).add(x.key));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const wide = window.matchMedia("(min-width: 640px)").matches;
      document.getElementById(`${wide ? "bkpi-row" : "bkpi-m"}-${x.key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }));
  };

  const view = useMemo(() => brigadirView({ live, T, tl, photoVers }), [live, T, tl, photoVers]);
  const name = (x) => (x.name ? tl(x.name) : "—");
  const sub = (x) => (x.kind === "verifix" ? T.srcVerifixHint : x.shift ? fill(T.shiftN, { n: x.shift }) : "—");
  const panel = (x) => <BkpiPanel row={x} prevRow={hist?.get(x.key) || null} data={data} live={live} T={T} onOpen={onOpen} />;
  const cols = 4 + live.length + 1;
  const nothing = zone || place != null ? T.bdGroupEmpty : rows.length ? T.nothing : T.noRows;
  const rankW = moves ? W.rankMoves : W.rank;
  const minWidth = rankW + W.name + W.shift + live.length * W.gate + W.total + W.chev;
  const result = (x) => <TotalBar total={x.pct ?? 0} max={100} text={`${x.pct ?? 0}%`} />;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-3 min-h-[36px]">
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
          {meta.map((m, i) => <span key={i}>{i > 0 && <span aria-hidden> · </span>}{m}</span>)}
        </p>
        <RulesButton label={T.rulesBtn} onClick={onRules} />
      </div>

      {/* A month with no brigadir in scope has nothing to stand on a podium or
          to count in a tile — the ranking's own empty row says so once. */}
      {all.length > 0 && (
        <>
          <BoardPodium rows={all} keys={live} rules={data?.rule} T={T} tl={tl} moves={moves} onPick={pick} view={view}
            place={place} onPlace={(r) => setPlace((p) => (p === r ? null : r))} />
          <BkpiTiles data={data} live={live} T={T} prev={hist ? prev : null} counts={counts} zone={zone} onZone={setZone} />
        </>
      )}

      <TableCard fixed minWidth={minWidth} scrollRef={scrollRef} mobileMaxHeight="none"
        mobile={shown.length ? shown.map((x) => {
          const isOpen = openKeys.has(x.key);
          return (
            <div key={x.key} id={`bkpi-m-${x.key}`} style={{ borderTop: "1px solid var(--border)", background: isOpen ? "var(--bg-inner)" : undefined, scrollMarginTop: 12 }}>
              <button type="button" onClick={() => toggle(x.key)} aria-expanded={isOpen}
                className="w-full text-left px-4 py-3 flex items-start gap-3 outline-none focus-visible:bg-[var(--bg-inner)]">
                <span className="flex flex-col items-center gap-0.5 flex-shrink-0">
                  <RankBadge rank={x.rank} medal={medalOf(x.rank, theme)} />
                  <Move d={moves ? moves.get(x.key) : undefined} T={T} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <BrigAvatar row={x} tl={tl} photoVers={photoVers} size={22} />
                    <span className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{name(x)}</span>
                  </span>
                  <span className="block text-xs mt-0.5 truncate" style={{ color: "var(--text-3)" }}>{sub(x)}</span>
                  {/* Label and verdict in two columns, so the figures line up
                      from one criterion to the next. */}
                  <span className="grid grid-cols-[max-content_auto] items-center gap-x-3 gap-y-1 mt-2.5">
                    {live.map((k) => (
                      <Fragment key={k}>
                        <span className="text-[10.5px]" style={{ color: "var(--text-3)" }}>{T.tabs[k]}</span>
                        <GateCell row={x} k={k} live={live} T={T} size="sm" />
                      </Fragment>
                    ))}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1.5 flex-shrink-0 pt-0.5">
                  <span className="text-base font-bold tabular-nums leading-none" style={{ color: "var(--text-1)" }}>{x.pct ?? 0}%</span>
                  <span className="block h-1 w-12 rounded-full overflow-hidden" style={{ background: "var(--border-md)" }} aria-hidden>
                    <span className="block h-full rounded-full" style={{ width: `${Math.min(100, x.pct ?? 0)}%`, background: "var(--brand)" }} />
                  </span>
                  <ChevronDown size={16} className={`mt-1 transition-transform ${isOpen ? "rotate-180" : ""}`} style={{ color: "var(--text-3)" }} aria-hidden />
                </span>
              </button>
              {isOpen && panel(x)}
            </div>
          );
        }) : <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{nothing}</p>}>
        <colgroup>
          <col style={{ width: rankW }} />
          <col />
          <col style={{ width: W.shift }} />
          {live.map((k) => <col key={k} style={{ width: W.gate }} />)}
          <col style={{ width: W.total }} />
          <col style={{ width: W.chev }} />
        </colgroup>
        <thead>
          <tr>
            <Th label={T.colRank} k="rank" sort={sort} onSort={onSort} align="center" hint={T.hRank} />
            <Th label={T.colBrigadir} k="name" sort={sort} onSort={onSort} />
            <Th label={T.colShift} k="shift" sort={sort} onSort={onSort} align="center" />
            {live.map((k) => (
              <Th key={k} label={T.tabs[k]} k={k} sort={sort} onSort={onSort}
                hint={`${T.kpi[k]} — ${ruleTextOf(data?.rule, k, T)}`} />
            ))}
            <Th label={T.colResult} k="pct" sort={sort} onSort={onSort} align="right" hint={T.hResult} />
            <th className="sticky top-0 z-10" style={{ background: "var(--bg-inner)" }} aria-label={T.bdDetails} />
          </tr>
        </thead>
        <tbody>
          {shown.length === 0 ? (
            <tr><td colSpan={cols} className="px-3 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{nothing}</td></tr>
          ) : shown.map((x) => {
            const isOpen = openKeys.has(x.key);
            return (
              <Fragment key={x.key}>
                <tr id={`bkpi-row-${x.key}`} className="cursor-pointer" onClick={() => toggle(x.key)}
                  style={{ scrollMarginTop: 52, ...(isOpen ? { background: "var(--bg-inner)" } : null) }}>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center justify-center gap-1.5">
                      <RankBadge rank={x.rank} medal={medalOf(x.rank, theme)} />
                      {moves && <span className="w-7 text-left"><Move d={moves.get(x.key)} T={T} /></span>}
                    </span>
                  </td>
                  <td className="px-3 py-2.5" title={name(x)}>
                    <span className="flex items-center gap-2.5 min-w-0">
                      <BrigAvatar row={x} tl={tl} photoVers={photoVers} size={28} />
                      <span className="text-sm font-medium truncate" style={{ color: "var(--text-1)" }}>{name(x)}</span>
                      {x.kind === "verifix" && <VerifixTag T={T} />}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-center text-sm" style={{ color: "var(--text-2)" }}>
                    {x.shift ? fill(T.shiftN, { n: x.shift }) : "—"}
                  </td>
                  {live.map((k) => (
                    <td key={k} className="px-3 py-2.5"><GateCell row={x} k={k} live={live} T={T} /></td>
                  ))}
                  <td className="px-3 py-2.5">{result(x)}</td>
                  <td className="px-1.5 py-2.5 text-center">
                    <button type="button" onClick={(e) => { e.stopPropagation(); toggle(x.key); }}
                      aria-expanded={isOpen} aria-controls={`bkpi-panel-${x.key}`} aria-label={fill(T.bdExpand, { name: name(x) })}
                      className="inline-grid place-items-center w-8 h-8 rounded-lg outline-none hover:bg-[var(--bg-accent)] focus-visible:ring-2 focus-visible:ring-[var(--brand-ring)]"
                      style={{ color: isOpen ? "var(--text-1)" : "var(--text-3)" }}>
                      <ChevronDown size={16} className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                  </td>
                </tr>
                {isOpen && (
                  <tr id={`bkpi-panel-${x.key}`} style={{ background: "var(--bg-inner)", borderTopWidth: 0 }}>
                    <td colSpan={cols} className="p-0 whitespace-normal">
                      {/* Pinned to the part of the card on screen, so a table
                          wider than its card never scrolls the panel away. */}
                      <div className="sticky left-0" style={vw ? { width: vw } : undefined}>{panel(x)}</div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </TableCard>
    </>
  );
}
