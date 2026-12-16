import { useMemo, useState } from "react";
import { CalendarRange } from "lucide-react";
import { SectionHead } from "../ui/DataTable";
import Button from "../ui/Button";
import { useTranslit } from "../../utils/transliterate";
import { fill } from "../../pages/kruText";
import { bandColor, fmtDay, fmtPct, keyOf, mondayOf, placeLabel, unitLabel } from "./kruUtil";

/**
 * «Auditlar xaritasi» — the page's concept: the audit is the unit. Each place
 * KRU audited is a row, each audit a dot on the day it happened, in the colour
 * of that audit's score; the row ends in the place's average (Σ scores ÷
 * audits) and how many audits made it. Weakest places first, production's
 * above AXO and the other places. A dot with minuses opens them in «Ro'yxat»
 * (the place and that day); a place's name opens all of its minuses.
 *
 * Up to 62 days a column is a day, past it a week, past two years a month —
 * a dot is then the period's audits pooled, each listed on hover.
 */

const LIMIT = 12;
const DAY = 86400000;

function columns(from, to) {
  const span = Math.round((new Date(to) - new Date(from)) / DAY) + 1;
  const grain = span > 730 ? "month" : span > 62 ? "week" : "day";
  const keys = [];
  const d = new Date((grain === "week" ? mondayOf(from) : grain === "month" ? from.slice(0, 7) + "-01" : from) + "T00:00:00Z");
  while (keys.length < 400) {
    const k = d.toISOString().slice(0, 10);
    if (k > to) break;
    keys.push(k);
    if (grain === "month") d.setUTCMonth(d.getUTCMonth() + 1);
    else d.setUTCDate(d.getUTCDate() + (grain === "week" ? 7 : 1));
  }
  return { grain, keys };
}

const PROD = new Set(["cell", "room"]);

export default function KruAuditMap({ rows, from, to, T, onOpen }) {
  const { tx, tl } = useTranslit();
  const [all, setAll] = useState(false);
  const { grain, keys } = useMemo(() => columns(from, to), [from, to]);
  const at = useMemo(() => new Map(keys.map((k, i) => [k, i])), [keys]);

  const prod = rows.filter((r) => PROD.has(r.kind));
  const rest = rows.filter((r) => !PROD.has(r.kind));
  const ordered = [...prod, ...rest];
  const shown = all ? ordered : ordered.slice(0, LIMIT);
  const colW = grain === "day" ? 18 : 22;
  // The place column is a phone's 88px and a wider screen's 150–220px (--nm / --nx below, the
  // card's 16px edge included): at 220 a phone saw seven days of the month beside it. The
  // first and last columns carry the card's edge themselves — a scroller's own padding is
  // where the pinned columns stop, and the days scrolled through it.
  const template = `minmax(var(--nm), var(--nx)) repeat(${keys.length}, minmax(${colW}px, 1fr)) 52px 80px`;
  const minWidth = `calc(var(--nx) + ${keys.length * colW + 132}px)`;

  const head = (k, i) => {
    if (grain === "day") {
      const d = Number(k.slice(8));
      return d === 1 || i === 0 ? `${d}.${k.slice(5, 7)}` : d;
    }
    if (grain === "week") return i % 2 === 0 ? fmtDay(k).slice(0, 5) : "";
    return `${k.slice(5, 7)}.${k.slice(2, 4)}`;
  };

  const row = (r) => {
    const cells = new Map();
    for (const v of r.visits) {
      const i = at.get(keyOf(grain, v.day));
      if (i == null) continue;
      (cells.get(i) || cells.set(i, []).get(i)).push(v);
    }
    const name = placeLabel(r, tl, tx);
    const unit = unitLabel({ key: r.unit, kind: r.unit.startsWith("m:") ? "brig" : r.unit, name: r.brigadir }, T, tl);
    return (
      <div key={r.key} role="row" className="contents">
        <div role="rowheader" className="sticky left-0 z-[1] flex items-center min-w-0 pl-4 pr-2 h-8"
          style={{ background: "var(--bg-card)" }}>
          <button type="button" onClick={() => onOpen({ place: [r.key] })}
            title={`${name} · ${unit} — ${fill(T.placeTip, { name, avg: fmtPct(r.avg), n: r.audits })}`}
            className="min-w-0 truncate text-left text-[13px] rounded-md px-1 -mx-1 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={{ color: "var(--text-1)" }}>
            {name}
          </button>
        </div>
        {keys.map((k, i) => {
          const vs = cells.get(i);
          if (!vs) return <div key={k} role="cell" className="h-8 border-l" style={{ borderColor: "var(--border)" }} />;
          const scores = vs.map((v) => v.score).filter((s) => s != null);
          const score = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
          const minuses = vs.reduce((a, v) => a + v.minuses, 0);
          const tip = vs.map((v) => fill(v.minuses ? T.dotTip : T.dotClean,
            { day: fmtDay(v.day), score: fmtPct(v.score), n: v.minuses })).join("\n");
          const dot = (
            <span aria-hidden className="block rounded-full"
              style={{ width: 12, height: 12, background: bandColor(score),
                boxShadow: vs.length > 1 ? `0 0 0 2px var(--bg-card), 0 0 0 3px ${bandColor(score)}` : undefined }} />
          );
          return (
            <div key={k} role="cell" className="h-8 border-l flex items-center justify-center" style={{ borderColor: "var(--border)" }}>
              {minuses > 0 ? (
                <button type="button" title={tip} aria-label={`${name}: ${tip}`}
                  onClick={() => onOpen(grain === "day" ? { place: [r.key], day: vs[0].day } : { place: [r.key] })}
                  className="grid place-items-center w-6 h-6 rounded-full outline-none hover:bg-[var(--bg-inner)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]">
                  {dot}
                </button>
              ) : (
                <span title={tip} aria-label={`${name}: ${tip}`} role="img" className="grid place-items-center w-6 h-6">{dot}</span>
              )}
            </div>
          );
        })}
        <div role="cell" className="h-8 flex items-center justify-end text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
          {r.audits}
        </div>
        <div role="cell" className="sticky right-0 z-[1] h-8 flex items-center justify-end gap-1.5 text-[13px] font-semibold tabular-nums pr-4"
          style={{ color: "var(--text-1)", background: "var(--bg-card)" }}>
          <span aria-hidden className="w-1.5 h-1.5 rounded-full" style={{ background: bandColor(r.avg) }} />
          {fmtPct(r.avg)}
        </div>
      </div>
    );
  };

  const divider = rest.length > 0 && prod.length > 0 && shown.length > prod.length;

  return (
    <div className="rounded-2xl overflow-hidden min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={CalendarRange} title={T.mapTitle} subtitle={T.mapSub} />
      <div className="overflow-x-auto pb-3">
        <div role="table" aria-label={T.mapTitle}
          className="grid items-center [--nm:104px] [--nx:104px] sm:[--nm:166px] sm:[--nx:236px]"
          style={{ gridTemplateColumns: template, minWidth }}>
          <div role="row" className="contents">
            <div role="columnheader" className="sticky left-0 z-[1] h-7" style={{ background: "var(--bg-card)" }} />
            {keys.map((k, i) => (
              <div key={k} role="columnheader" className="h-7 flex items-end justify-center pb-1 text-[10px] tabular-nums whitespace-nowrap"
                style={{ color: "var(--text-3)" }}>{head(k, i)}</div>
            ))}
            <div role="columnheader" className="h-7 flex items-end justify-end pb-1 text-[11px]" style={{ color: "var(--text-3)" }}>{T.mapAudits}</div>
            <div role="columnheader" className="sticky right-0 z-[1] h-7 flex items-end justify-end pb-1 pr-4 text-[11px]"
              style={{ color: "var(--text-3)", background: "var(--bg-card)" }}>{T.mapAvg}</div>
          </div>
          {shown.slice(0, divider ? prod.length : shown.length).map(row)}
          {divider && (
            <div role="row" className="contents">
              <div role="cell" className="sticky left-0 h-8 flex items-end pb-1 pl-4 text-[11px] font-medium uppercase tracking-wide"
                style={{ gridColumn: "1 / -1", color: "var(--text-3)", background: "var(--bg-card)" }}>{T.mapOthers}</div>
            </div>
          )}
          {divider && shown.slice(prod.length).map(row)}
        </div>
      </div>
      {ordered.length > LIMIT && (
        <div className="px-4 py-2.5" style={{ borderTop: "1px solid var(--border)" }}>
          <Button size="sm" variant="ghost" onClick={() => setAll((x) => !x)}>
            {all ? T.mapLess : fill(T.mapMore, { n: ordered.length })}
          </Button>
        </div>
      )}
    </div>
  );
}
