import { useState } from "react";
import { UsersRound } from "lucide-react";
import { SectionHead } from "../ui/DataTable";
import Button from "../ui/Button";
import { useTranslit } from "../../utils/transliterate";
import { fill } from "../../pages/kruText";
import { TARGET, bandColor, fmtPct, placeLabel, unitLabel } from "./kruUtil";

/**
 * «Bo'linmalar» — who is weak, and is it one place or all of them. A strip
 * per unit (a brigadir, AXO, the other places): each of its places' averages
 * a dot, the unit's own average (the average of those) a bar across it, the
 * KPI line dashed through every strip. A brigadir whose one cell drags the
 * rest down reads differently from one whose every cell sits low — a bar of
 * the average alone cannot say which. A unit's name narrows the page to it, a
 * dot opens that place's minuses. AXO and the other places close the list
 * under a divider of their own — never cut by «show all», which shortens the
 * brigadirs only.
 */

const LIMIT = 12;

export default function KruUnits({ units, places, T, onNarrow, onOpen }) {
  const { tx, tl } = useTranslit();
  const [all, setAll] = useState(false);
  const scored = units.filter((u) => u.avg != null);
  const brigs = scored.filter((u) => u.kind === "brig");
  const rest = scored.filter((u) => u.kind !== "brig");
  const shownBrigs = all ? brigs : brigs.slice(0, LIMIT);
  const byKey = new Map(places.map((p) => [p.key, p]));

  // The axis starts below the lowest place, on a ten, and always shows the KPI line with room to its left.
  const low = Math.min(...scored.flatMap((u) => u.dots.map((d) => d.avg)), TARGET);
  const lo = Math.max(0, Math.min(TARGET - 20, Math.floor((low - 2) / 10) * 10));
  const x = (v) => `${((Math.max(lo, Math.min(100, v)) - lo) / (100 - lo)) * 100}%`;
  const ticks = [];
  for (let t = lo; t <= 100; t += 10) ticks.push(t);

  const row = (u) => {
    const name = unitLabel(u, T, tl);
    return (
      <li key={u.key} className="grid grid-cols-[96px_minmax(0,1fr)_60px] sm:grid-cols-[140px_minmax(0,1fr)_112px] items-center gap-3 px-4 h-11"
        style={{ borderTop: "1px solid var(--border)" }}>
        <button type="button" onClick={() => onNarrow({ unit: [u.key] })}
          title={u.kind === "brig" ? [tl(u.name || ""), u.shift ? fill(T.shiftN, { n: u.shift }) : null].filter(Boolean).join(" · ") : name}
          className="min-w-0 truncate text-left text-sm rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          style={{ color: "var(--text-1)" }}>
          {name}
        </button>
        <div className="relative h-6" role="img"
          aria-label={`${name}: ${fmtPct(u.avg)}, ${fill(T.unitPlaces, { n: u.places })}`}>
          <span aria-hidden className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 rounded-full" style={{ background: "var(--bg-inner)" }} />
          <span aria-hidden className="absolute top-0 bottom-0 border-l border-dashed" style={{ left: x(TARGET), borderColor: "var(--text-3)" }} />
          {u.dots.map((d) => {
            const p = byKey.get(d.key);
            const label = p ? placeLabel(p, tl, tx) : d.key;
            return (
              <button key={d.key} type="button" onClick={() => onOpen({ place: [d.key] })}
                title={`${label} — ${fmtPct(d.avg)}`} aria-label={`${label} — ${fmtPct(d.avg)}`}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center w-5 h-5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                style={{ left: x(d.avg) }}>
                <span aria-hidden className="block w-2.5 h-2.5 rounded-full"
                  style={{ background: bandColor(d.avg), opacity: 0.85, boxShadow: "0 0 0 1.5px var(--bg-card)" }} />
              </button>
            );
          })}
          <span aria-hidden className="absolute top-0.5 bottom-0.5 w-[3px] -translate-x-1/2 rounded-full pointer-events-none"
            style={{ left: x(u.avg), background: "var(--text-1)" }} />
        </div>
        <span className="flex items-baseline justify-end gap-2 whitespace-nowrap">
          <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{fmtPct(u.avg)}</span>
          <span className="hidden sm:inline text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{fill(T.unitPlaces, { n: u.places })}</span>
        </span>
      </li>
    );
  };

  return (
    <div className="rounded-2xl overflow-hidden min-w-0 flex flex-col" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={UsersRound} title={T.unitsTitle} subtitle={T.unitsSub} />
      <ul className="flex-1">
        {shownBrigs.map(row)}
        {rest.length > 0 && brigs.length > 0 && (
          <li className="px-4 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>{T.mapOthers}</li>
        )}
        {rest.map(row)}
      </ul>
      {/* the strips' scale, under the tracks */}
      <div aria-hidden className="grid grid-cols-[96px_minmax(0,1fr)_60px] sm:grid-cols-[140px_minmax(0,1fr)_112px] gap-3 px-4 pb-2 pt-1">
        <span />
        <div className="relative h-4 text-[10px] tabular-nums" style={{ color: "var(--text-3)" }}>
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: x(t) }}>{t}</span>
          ))}
        </div>
        <span />
      </div>
      {brigs.length > LIMIT && (
        <div className="px-4 py-2.5" style={{ borderTop: "1px solid var(--border)" }}>
          <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>
            {all ? T.unitsLess : fill(T.unitsMore, { n: brigs.length })}
          </Button>
        </div>
      )}
    </div>
  );
}
