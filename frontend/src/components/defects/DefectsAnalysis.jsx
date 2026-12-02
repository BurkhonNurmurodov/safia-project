/**
 * «Tahlil» (/defects?tab=analytics, 2026-12-02) — where the brak is, without
 * opening a cell and an SKU one by one. Insight: a quality lead's question is
 * «which cells, which SKUs, which defects — and is it getting better?», and
 * the sheet answers it for one pair at a time. Concept: the page opens on WHERE
 * (cells and SKUs ranked by brak %), then WHAT (the defects by how often they
 * were written down) and WHEN (brak % over the period) — and every bar opens
 * what it ranks: a cell or a defect «Ro'yxat» filtered to it, an SKU its own
 * control sheet on the week of its last brak.
 *
 * Counts are in each line's own unit (dona, kg, litr, qozon), so nothing here
 * adds one unit to another: places are compared by brak % (brak ÷ ФАКТ, the
 * sheet's arithmetic, pooled over a group's lines), defects by how often.
 *
 *   tiles     brak % of the period · cells with brak of those tracked ·
 *             SKUs with brak of those tracked
 *   where     cells and SKUs by brak %, highest first
 *   what      the defects by how often they were written (in how many cells)
 *   when      brak % per day (per week past 92 days, per month past two
 *             years) with the period's own % dashed across it
 */
import { useMemo, useState } from "react";
import ReactApexChart from "react-apexcharts";
import { BarChart3, ClipboardList, LayoutGrid, LineChart, Package, PartyPopper } from "lucide-react";
import KPICard from "../ui/KPICard";
import { Meter, RankRow } from "../ui/Meter";
import { SectionHead } from "../ui/DataTable";
import EmptyState from "../ui/EmptyState";
import Button from "../ui/Button";
import { SkeletonBlock } from "../ui/Skeleton";
import { useChartTheme } from "../../hooks/useChartTheme";
import useElementWidth from "../../hooks/useElementWidth";
import { axisLabelPx, listChartDays, padChartFrom, ticksForWidth } from "../../utils/chartRange";
import { bucketTick, bucketTitle, trendGrain } from "../../utils/trendBuckets";
import { cellLabel } from "../../utils/cellName";
import { DefectCode, RATE_HUE, fmtDay, hueOf, mondayOf } from "./defectsUtil";
import { fill } from "../../pages/defectsText";

const LIMIT = 8;
const card = "rounded-2xl overflow-hidden min-w-0 flex flex-col";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };

// The period's days → points: Σ brak ÷ Σ ФАКТ per day, per week or per month —
// a bucket's % is its days pooled, never an average of their percentages.
function bucketize(trend, from, to) {
  const byDay = new Map(trend.map((p) => [p.date, p]));
  const first = trend.length ? trend[0].date : from;
  const start = first > from ? first : from;
  const days = listChartDays(padChartFrom(start, to), to);
  const grain = trendGrain(days.length);
  const points = [];
  let cur = null;
  for (const d of days) {
    const key = grain === "day" ? d : grain === "week" ? mondayOf(d) : d.slice(0, 7);
    if (!cur || cur.key !== key) {
      cur = { key, day: d, from: d, to: d, brak: 0, fact: 0, any: false };
      points.push(cur);
    }
    cur.to = d;
    const p = byDay.get(d);
    if (p) {
      cur.any = true;
      cur.brak += p.brak;
      cur.fact += p.fact;
    }
  }
  for (const p of points) p.pct = p.any && p.fact > 0 ? (p.brak * 100) / p.fact : null;
  return { grain, points };
}

// A ranking card: the first eight, and «All · N» in its head — in the head,
// so the two cards of a row keep one height whichever of them is longer.
function RankCard({ icon, color, title, subtitle, items, renderRow, T, className = "" }) {
  const [all, setAll] = useState(false);
  const list = all ? items : items.slice(0, LIMIT);
  return (
    <div className={`${card} ${className}`} style={cardStyle}>
      <SectionHead icon={icon} color={color} title={title} subtitle={subtitle}
        right={items.length > LIMIT ? (
          <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? T.showLess : fill(T.showAll, { n: items.length })}
          </Button>
        ) : null} />
      {items.length === 0 ? (
        <EmptyState icon={PartyPopper} title={T.noBrak} message="" showUploadLink={false} height="h-40" />
      ) : (
        <ul>{list.map(renderRow)}</ul>
      )}
    </div>
  );
}

export default function DefectsAnalysis({ q, T, t, tl, tx, pct, filtered, onClearAll, onCell, onDefect, onSku }) {
  const data = q.data;
  const { chartTheme, gridColor, labelColor, legendColor } = useChartTheme();
  const [trendRef, trendW] = useElementWidth();
  const thisYear = String(new Date().getFullYear());

  const trend = useMemo(() => (data ? bucketize(data.trend, data.period.from, data.period.to) : null), [data]);
  const facets = data?.facets;
  const cellOf = useMemo(() => new Map((facets?.cells || []).map((c) => [c.id, c])), [facets]);
  const defectOf = useMemo(() => new Map((facets?.defects || []).map((d) => [d.id, d])), [facets]);

  if (q.isLoading || (!data && !q.isError)) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => <SkeletonBlock key={i} className={`h-[124px] rounded-xl ${i === 0 ? "col-span-2 sm:col-span-1" : ""}`} />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonBlock className="h-80 rounded-2xl" /><SkeletonBlock className="h-80 rounded-2xl" />
        </div>
      </div>
    );
  }
  if (q.isError) {
    return <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => q.refetch()}>{T.retry}</Button>} />;
  }
  const tot = data.total;
  if (!data.rows.length && !tot.skus_tracked) {
    return <EmptyState icon={ClipboardList} title={filtered ? T.noMatch : T.noData} message="" showUploadLink={false} height="h-72"
      action={filtered ? <Button size="lg" variant="secondary" onClick={onClearAll}>{T.clearAll}</Button> : null} />;
  }

  // ── where: cells and SKUs by brak % ────────────────────────────────────
  const top = (list) => Math.max(0, ...list.map((x) => x.pct || 0)) || 1;
  const cellTop = top(data.cells);
  const skuTop = top(data.skus);
  const cellName = (c) => (c ? cellLabel(c.code, c.leader ? tl(c.leader) : "") : "");
  const cellNode = (c) => (
    <>
      <span className="font-mono font-semibold">{c?.code}</span>
      {c?.leader && <span style={{ color: "var(--text-3)" }}> · {tl(c.leader)}</span>}
    </>
  );
  const pctText = (v) => (v == null ? "—" : pct(v));

  // ── what: the defects by how often ─────────────────────────────────────
  const timesTop = Math.max(1, ...data.defects.map((d) => d.times));

  // ── when: brak % per day / week / month ────────────────────────────────
  const pts = trend.points;
  const labels = pts.map((p) => bucketTick(p.from, trend.grain));
  const trendTitle = trend.grain === "month" ? T.trendMonth : trend.grain === "week" ? T.trendWeek : T.trendDay;
  const dayFmt = (iso) => fmtDay(iso, thisYear);
  const trendOpts = {
    chart: { type: "line", toolbar: { show: false }, background: "transparent", zoom: { enabled: false },
      animations: { speed: 250 }, fontFamily: "inherit" },
    theme: chartTheme,
    colors: [RATE_HUE],
    stroke: { width: 2.5, curve: "straight" },
    markers: { size: pts.length > 45 ? 0 : 3.5, strokeWidth: 0, hover: { size: 5 } },
    dataLabels: { enabled: false },
    xaxis: {
      categories: labels,
      tickAmount: ticksForWidth(trendW, labels.length, axisLabelPx(labels)),
      labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: labelColor, fontSize: "11px" } },
      axisBorder: { show: false }, axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: { min: 0, forceNiceScale: true, labels: { style: { colors: labelColor, fontSize: "11px" }, formatter: (v) => pct(v) } },
    grid: { borderColor: gridColor, strokeDashArray: 3, padding: { left: 4, right: 8 } },
    annotations: tot.pct != null ? { yaxis: [{
      y: tot.pct, borderColor: legendColor, strokeDashArray: 5,
      label: { text: fill(T.periodLine, { v: pct(tot.pct) }), position: "left", textAnchor: "start", offsetX: 6,
        borderWidth: 0, style: { background: "transparent", color: legendColor, fontSize: "11px" } },
    }] } : {},
    tooltip: {
      x: { formatter: (_v, o) => bucketTitle(pts[o.dataPointIndex], trend.grain, dayFmt, t) },
      y: { formatter: (v) => pctText(v) },
    },
  };

  const share = (n, of) => (of ? Math.round((n * 100) / of) : 0);
  // As tall as the defects card beside it (a ranking row is ~42px), so the
  // row ends on one line.
  const trendH = Math.max(240, Math.min(400, 42 * Math.min(LIMIT, data.defects.length) + 4));

  return (
    <div className="space-y-4">
      {/* ── how much, and how widespread ────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <KPICard className="col-span-2 sm:col-span-1" label={T.kPct} value={pctText(tot.pct)} size="lg"
          valueColor={RATE_HUE} sub={T.kPctSub} />
        <KPICard label={T.kCells} value={tot.cells_brak.toLocaleString("ru-RU")} sub={fill(T.ofTracked, { n: tot.cells_tracked })}>
          <div className="mt-3"><Meter value={share(tot.cells_brak, tot.cells_tracked)} color={RATE_HUE}
            label={`${T.kCells}: ${tot.cells_brak} / ${tot.cells_tracked}`} /></div>
        </KPICard>
        <KPICard label={T.kSkus} value={tot.skus_brak.toLocaleString("ru-RU")} sub={fill(T.ofTracked, { n: tot.skus_tracked })}>
          <div className="mt-3"><Meter value={share(tot.skus_brak, tot.skus_tracked)} color={RATE_HUE}
            label={`${T.kSkus}: ${tot.skus_brak} / ${tot.skus_tracked}`} /></div>
        </KPICard>
      </div>

      {/* ── where: a cell opens its rows, an SKU its control sheet ──────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <RankCard icon={LayoutGrid} color={RATE_HUE} title={T.cellsTitle} subtitle={T.byPct} T={T}
          items={data.cells}
          renderRow={(x) => {
            const c = cellOf.get(x.cell_id);
            return (
              <RankRow key={x.cell_id} label={cellNode(c)} title={cellName(c)}
                value={((x.pct || 0) * 100) / cellTop} valueText={pctText(x.pct)} color={RATE_HUE}
                sub={x.pct == null ? T.noFact : fill(T.skusN, { n: x.skus })}
                onClick={() => onCell(x.cell_id)} />
            );
          }} />
        <RankCard icon={Package} color={RATE_HUE} title={T.skusTitle} subtitle={T.byPct} T={T}
          items={data.skus}
          renderRow={(x) => {
            const c = cellOf.get(x.cell_id);
            const name = `${tx(x.name)}${x.op ? ` · ${tx(x.op)}` : ""}`;
            return (
              <RankRow key={`${x.cell_id}|${x.sku}`} title={`${cellName(c)} — ${name} · ${T.openSheet}`}
                label={<><span className="font-mono" style={{ color: "var(--text-3)" }}>{c?.code} · </span>{name}</>}
                value={((x.pct || 0) * 100) / skuTop} valueText={pctText(x.pct)} color={RATE_HUE}
                sub={x.pct == null ? T.noFact : fill(T.lastOn, { d: fmtDay(x.last, thisYear) })}
                onClick={() => onSku(x)} />
            );
          }} />
      </div>

      {/* ── what, and when ──────────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 flex flex-col">
          <RankCard className="flex-1" icon={BarChart3} color="#3b82f6" title={T.defTitle} subtitle={T.defSub} T={T}
            items={data.defects}
            renderRow={(x) => {
              const d = defectOf.get(x.defect_id);
              return (
                <RankRow key={x.defect_id} title={d ? `${d.code} ${tx(d.name)}` : ""}
                  label={<span className="inline-flex items-center gap-2 min-w-0 max-w-full align-middle">
                    {d && <DefectCode code={d.code} />}<span className="truncate">{d ? tx(d.name) : ""}</span></span>}
                  value={(x.times * 100) / timesTop} valueText={x.times.toLocaleString("ru-RU")}
                  color={d ? hueOf(d.code) : RATE_HUE} sub={fill(T.inCells, { n: x.cells })}
                  onClick={() => onDefect(x.defect_id)} />
              );
            }} />
        </div>
        <div className={card} style={cardStyle}>
          <SectionHead icon={LineChart} color={RATE_HUE} title={trendTitle} />
          <div ref={trendRef} className="px-2 pb-3">
            {pts.some((p) => p.pct != null) ? (
              <ReactApexChart key={trend.grain} type="line" height={trendH} options={trendOpts}
                series={[{ name: T.kPct, data: pts.map((p) => (p.pct == null ? null : Math.round(p.pct * 100) / 100)) }]} />
            ) : (
              <EmptyState icon={LineChart} title={T.noFact} message="" showUploadLink={false} height="h-40" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
