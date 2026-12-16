// «Brigadirlar KPI» — the top of the board, read the way «Liderlar KPI»'s is
// (2026-12-16, the operator: «rebuild the page making it look like Leaders'
// KPI»): the podium of the three best PLACES — the leaders' own podium
// (`kpi/BoardHero` BoardPodium) told how a brigadir row reads (`bkpiView.jsx`)
// — and four equal tiles in the leaders' boxes, said in this KPI's terms: the
// team's average result, everybody through every counted criterion, nobody
// through any, and how many passed each criterion. The two zone tiles filter
// the ranking. Nothing here computes a figure: verdicts, counts and the
// server's own totals.
import { AlertTriangle, BarChart3, CheckCircle2, MinusCircle, Gauge, XCircle } from "lucide-react";
import ProfileAvatar from "../ui/ProfileAvatar";
import { fill } from "../../pages/brigadirsKpiText";
import { Bar, Hero, Label, Tile, ZoneTile } from "../kpi/BoardHero";
import { Delta } from "../kpi/KpiBits";
import { n0 } from "../kpi/kpiUtil";
import { GATE_INK, figureOfGate, gateOf, pct1 } from "./bkpiUtil";

// A brigadir's face: their unit's profile photo, else the tinted initials.
export function BrigAvatar({ row, tl, photoVers, size = 28 }) {
  const key = row.kind === "unit" && row.id ? `supervisor:${row.id}` : null;
  const name = row.name ? tl(row.name) : "—";
  return (
    <ProfileAvatar name={name} colorKey={row.name || row.key} profileKey={key}
      photoVer={key ? photoVers?.[key] : undefined} size={size} />
  );
}

const STATE_ICON = { pass: CheckCircle2, fail: XCircle, nodata: MinusCircle };

// One counted criterion of one brigadir: the verdict as an icon in its colour
// (the word is in the label and for a screen reader), the figure beside it.
export function GateCell({ row, k, live, T, size = "md" }) {
  const s = gateOf(row, k, live);
  const Icon = STATE_ICON[s];
  const v = figureOfGate(row, k);
  const word = { pass: T.gPass, fail: T.gFail, nodata: T.gNoData }[s];
  const sm = size === "sm";
  return (
    <span className={`inline-flex items-center ${sm ? "gap-1.5" : "gap-2"}`} title={`${T.kpi[k]}: ${v == null ? "—" : pct1(v)} · ${word}`}>
      <Icon size={sm ? 14 : 16} strokeWidth={2.25} style={{ color: GATE_INK[s] }} aria-hidden />
      <span className={`${sm ? "text-xs" : "text-sm"} tabular-nums font-semibold`} style={{ color: v == null ? "var(--text-4)" : "var(--text-1)" }}>
        {v == null ? "—" : pct1(v)}
      </span>
      <span className="sr-only">{word}</span>
    </span>
  );
}

// The four tiles. `counts` are the result groups of the month's rows
// (`groupOf`); `zone` is the pressed one («all» · «none»), the ranking showing
// only its brigadirs.
export function BkpiTiles({ data, live, T, prev, counts, zone, onZone }) {
  const tot = data?.totals || {};
  const n = data?.rows?.length || 0;
  const avg = tot.avg_pct;
  const dAvg = prev && avg != null && prev.totals?.avg_pct != null ? avg - prev.totals.avg_pct : null;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
      <Tile className="col-span-2 lg:col-span-1">
        <Label dot={<Gauge size={14} style={{ color: "var(--brand-text)" }} aria-hidden />}>{T.bdTeamAvg}</Label>
        <Hero value={avg == null ? "—" : Number(avg).toFixed(1).replace(/\.0$/, "")} unit="%" />
        <div className="mt-3"><Bar value={avg == null ? 0 : avg / 100} color="var(--brand)" /></div>
        <div className="mt-auto pt-2.5 text-xs leading-snug flex items-center gap-1.5 flex-wrap" style={{ color: "var(--text-3)" }}>
          {dAvg != null
            ? <span className="inline-flex items-center gap-1"><Delta d={dAvg} digits={1} />{T.bdVsPrev}</span>
            : fill(T.bdBrigBest, { n: n0(n), best: tot.best == null ? "—" : `${tot.best}%` })}
        </div>
      </Tile>

      <ZoneTile label={T.grp_all} Icon={CheckCircle2} tone="ok" count={counts.all} total={n} def={T.grpDef_all}
        pressed={zone === "all"} onToggle={() => onZone(zone === "all" ? null : "all")} T={T} />
      <ZoneTile label={T.grp_none} Icon={AlertTriangle} tone="bad" count={counts.none} total={n} def={T.grpDef_none}
        pressed={zone === "none"} onToggle={() => onZone(zone === "none" ? null : "none")} T={T} />

      <Tile className="col-span-2 lg:col-span-1">
        <Label dot={<BarChart3 size={14} style={{ color: "var(--text-3)" }} aria-hidden />}>{T.bdByKpi}</Label>
        <div className="mt-3 space-y-2">
          {live.map((k) => {
            const p = tot[k]?.passed ?? 0;
            const pp = prev?.totals?.[k]?.passed;
            return (
              <div key={k} className="flex items-center gap-2 text-xs" title={fill(T.bdByKpiRow, { kpi: T.kpi[k], p: n0(p), n: n0(n) })}>
                <span className="w-[34%] lg:w-[40%] truncate" style={{ color: "var(--text-2)" }}>{T.tabs[k]}</span>
                <span className="flex-1 min-w-0"><Bar value={n ? p / n : 0} color={GATE_INK.pass} /></span>
                <span className="w-7 text-right font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{n0(p)}</span>
                {prev && (
                  <span className="w-9 flex-shrink-0">{pp != null && <Delta d={p - pp} title={T.bdVsPrev} />}</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-auto pt-2.5 text-xs leading-snug" style={{ color: "var(--text-3)" }}>{fill(T.bdByKpiDef, { n: n0(n) })}</div>
      </Tile>
    </div>
  );
}
