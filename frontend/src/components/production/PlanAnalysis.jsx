// «Reja o'zgarishlari» → «Tahlil»: how far the plans moved from SAP's, drawn.
// Concept: SAP's plan is the ZERO LINE — every figure is a distance from it.
// Work taken away reads below the line and in red, work added above it and in
// green, on the tiles, the day chart and both rankings alike. Hours of work are
// the measure (a kilogram and a piece are never added); a count of products is
// the chart's other reading. Data: GET /api/production/plan-requests/analysis.
import { useMemo, useState } from "react";
import ReactApexChart from "react-apexcharts";
import KPICard from "../ui/KPICard";
import SegmentedToggle from "../ui/SegmentedToggle";
import { SectionHead } from "../ui/DataTable";
import { SplitBar, SplitLegend, FigureList, RankRow } from "../ui/Meter";
import { SkeletonBlock } from "../ui/Skeleton";
import { useChartTheme } from "../../hooks/useChartTheme";
import useElementWidth from "../../hooks/useElementWidth";
import { ticksForWidth, axisLabelPx, padChartFrom, listChartDays } from "../../utils/chartRange";
import { bucketTrend, bucketTick, bucketTitle } from "../../utils/trendBuckets";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { day as dmy, num, diffOf, pctText } from "./planRequestUtil";

const DOWN = "#ef4444", UP = "#22c55e", ADDED = "#86efac", WAIT = "#eab308", OFF = "#94a3b8";
const CHART_H = 264;
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };

// Minutes of work as a person says them: «40 daqiqa», «33,8 soat».
const span = (min, t) => {
  const a = Math.abs(min);
  const [k, n] = a < 59.5 ? ["minutes", Math.round(a)] : ["hours", Math.round(a / 6) / 10];
  return t(`production.planReq.${k}`).replace("{n}", num(n));
};
const signed = (min, t) => (Math.abs(min) < 0.5 ? "" : min > 0 ? "+" : "−") + span(min, t);
// How long somebody has waited, or an answer took: minutes, hours, then days.
const waited = (min, t) => (min < 48 * 60 ? span(min, t)
  : t("production.planReq.an.days").replace("{n}", num(Math.round(min / 1440))));

function Tiles({ a, onWaiting }) {
  const { t } = useLang();
  const T = (k) => t(`production.planReq.an.${k}`);
  const tot = a.total, o = a.outcome;
  const net = tot.new_min - tot.sap_min;
  const measured = tot.lines > tot.no_labor;
  const asked = Object.values(o).reduce((s, n) => s + n, 0);
  // the number and its unit apart: «−24,5» loud, «soat» quiet
  const [figure, ...unit] = signed(net, t).split(" ");
  const pct = diffOf(tot.sap_min, tot.new_min);
  const work = [
    { key: "down", label: T("removed"), value: tot.down_min, color: DOWN, text: span(tot.down_min, t) },
    { key: "up", label: T("put"), value: tot.up_min, color: UP, text: span(tot.up_min, t) },
  ];
  const kinds = [
    { key: "down", label: T("sDown"), value: tot.down, color: DOWN },
    { key: "up", label: T("sUp"), value: tot.up - tot.added, color: UP },
    { key: "added", label: T("sAdded"), value: tot.added, color: ADDED },
  ].filter((p) => p.value > 0);
  const ends = [
    { key: "approved", label: t("production.planReq.st.approved"), value: o.approved, color: UP },
    { key: "rejected", label: t("production.planReq.st.rejected"), value: o.rejected, color: DOWN },
    { key: "asked", label: T("oAsked"), value: o.asked, color: WAIT },
    { key: "dropped", label: t("production.planReq.st.cancelled"), value: o.cancelled + o.withdrawn, color: OFF },
  ].filter((p) => p.value > 0);
  const clock = [
    ...(a.waiting && a.oldest_wait_min != null ? [{ key: "old", label: T("oldest"), title: T("oldestHint"), value: waited(a.oldest_wait_min, t), color: "var(--status-warn)" }] : []),
    ...(a.answer_min != null ? [{ key: "ans", label: T("answerTime"), title: T("answerHint"), value: waited(a.answer_min, t) }] : []),
  ];
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <KPICard size="lg" label={T("work")} tooltip={t("production.planReq.workHint")}
        value={measured || !tot.lines ? figure : "—"} unit={measured || !tot.lines ? unit.join(" ") : undefined}
        sub={measured && pct != null ? T("workSub").replace("{a}", span(tot.sap_min, t)).replace("{b}", span(tot.new_min, t)).replace("{p}", pctText(pct)) : undefined}>
        {measured && (<>
          <SplitBar parts={work} height={8} />
          <SplitLegend parts={work} className="mt-2" />
        </>)}
      </KPICard>
      <KPICard label={T("products")} value={num(tot.lines)}>
        {kinds.length > 0 && (<>
          <SplitBar parts={kinds} height={8} />
          <SplitLegend parts={kinds} className="mt-2" />
        </>)}
      </KPICard>
      <KPICard label={T("requests")} value={num(asked)}>
        {ends.length > 0 && (<>
          <SplitBar parts={ends} height={8} />
          <SplitLegend parts={ends} className="mt-2" />
        </>)}
      </KPICard>
      <KPICard label={t("production.planReq.tabWaiting")} value={num(a.waiting)}
        valueColor={a.waiting ? "var(--status-warn)" : undefined}
        onValueClick={a.waiting ? onWaiting : undefined} pressable ariaLabel={`${t("production.planReq.tabWaiting")}: ${a.waiting}`}>
        <FigureList rows={clock} empty={T("allAnswered")} />
      </KPICard>
    </div>
  );
}

// Each day's changes around SAP's plan: added above the line, taken away below.
function DayChart({ days, range, today }) {
  const { t } = useLang();
  const T = (k) => t(`production.planReq.an.${k}`);
  const th = useChartTheme();
  const [ref, width] = useElementWidth();
  const [measure, setMeasure] = useState("work");
  const byWork = measure === "work";

  const { grain, points } = useMemo(() => {
    const by = Object.fromEntries(days.map((d) => [d.day, d]));
    const last = days[days.length - 1]?.day;
    const to = range ? range.to : (last > today ? last : today);
    const axis = listChartDays(padChartFrom(range ? range.from : days[0]?.day, to), to);
    return bucketTrend(axis.map((d) => ({
      day: d, open: 0,
      opened: byWork ? (by[d]?.up_min ?? 0) / 60 : (by[d]?.up ?? 0),
      closed: byWork ? (by[d]?.down_min ?? 0) / 60 : (by[d]?.down ?? 0),
    })));
  }, [days, range, today, byWork]);
  const labels = useMemo(() => points.map((p) => bucketTick(p.day, grain)), [points, grain]);
  const round = (v) => (byWork ? Math.round(Math.abs(v) * 10) / 10 : Math.round(Math.abs(v)));
  const series = [
    { name: T("sUp"), data: points.map((p) => round(p.opened)) },
    { name: T("sDown"), data: points.map((p) => -round(p.closed)) },
  ];
  // One step for both sides of the line, so the ticks below SAP's plan are
  // named like the ones above it (Apex's own scale left them out).
  const hi = Math.max(0, ...points.map((p) => p.opened)), lo = Math.max(0, ...points.map((p) => p.closed));
  const rough = (hi + lo) / 5 || 1, pow = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(byWork ? 0 : 1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough));
  const yMax = Math.ceil(hi / step) * step || (lo ? 0 : step), yMin = -Math.ceil(lo / step) * step;
  const said = (v) => (byWork ? t("production.planReq.hours").replace("{n}", num(round(v)))
    : T("nLines").replace("{n}", num(round(v))));

  const options = {
    chart: {
      type: "bar", stacked: true, background: "transparent", toolbar: { show: false }, zoom: { enabled: false },
      animations: { enabled: false }, fontFamily: "inherit",
    },
    theme: th.chartTheme,
    colors: [UP, DOWN],
    plotOptions: { bar: { columnWidth: points.length > 45 ? "86%" : points.length > 14 ? "64%" : "36%", borderRadius: 2 } },
    dataLabels: { enabled: false },
    stroke: { width: 0 },
    grid: { borderColor: th.gridColor, strokeDashArray: 3, padding: { left: 6, right: 6 } },
    legend: { labels: { colors: th.legendColor }, fontSize: "11px", position: "top", horizontalAlign: "left", markers: { size: 5 } },
    // the line everything is measured from — its tick on the axis reads «SAP»
    annotations: { yaxis: [{ y: 0, borderColor: th.legendColor, strokeDashArray: 0 }] },
    xaxis: {
      categories: labels,
      tickAmount: ticksForWidth(width, labels.length, axisLabelPx(labels)),
      tickPlacement: "on",
      labels: { style: { colors: th.labelColor, fontSize: "10px" }, rotate: 0, hideOverlappingLabels: true },
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false },
    },
    yaxis: {
      min: yMin, max: yMax, tickAmount: Math.round((yMax - yMin) / step),
      labels: { style: { colors: th.labelColor, fontSize: "10px" }, formatter: (v) => (Math.abs(v) < 1e-9 ? "SAP" : `${v < 0 ? "−" : "+"}${num(round(v))}`) },
    },
    tooltip: {
      theme: th.tooltipTheme, shared: true, intersect: false,
      x: { formatter: (_v, o) => bucketTitle(points[o?.dataPointIndex], grain, dmy, t) },
      y: { formatter: said },
    },
    states: { active: { filter: { type: "none" } } },
  };

  return (
    <section className="rounded-2xl" style={card}>
      <SectionHead title={T(grain === "week" ? "byWeek" : grain === "month" ? "byMonth" : "byDay")}
        right={(
          <SegmentedToggle size="sm" value={measure} onChange={setMeasure}
            options={[["work", T("mWork")], ["count", T("mCount")]]} />
        )} />
      <div ref={ref} className="px-2 pb-2" style={{ minHeight: CHART_H + 8 }}>
        {width > 0 && <ReactApexChart type="bar" height={CHART_H} options={options} series={series} />}
      </div>
    </section>
  );
}

// Who, or what, moved the plan the most: one row each, its bar drawn around
// SAP's plan — the work taken away to the left of the tick, the work added to
// the right — both against the list's own longest side.
function Ranking({ title, right, rows, hint }) {
  const { t } = useLang();
  const byWork = rows.some((r) => r.down_min + r.up_min > 0);
  const sides = (r) => (byWork ? [r.down_min, r.up_min] : [r.down, r.up]);
  const top = Math.max(...rows.flatMap(sides), 1e-9);
  return (
    <section className="rounded-2xl overflow-hidden" style={card}>
      <SectionHead title={title} right={right} />
      <ul className="-mt-px">
        {rows.map((r) => (
          <RankRow key={r.key} label={r.label} title={`${r.label} — ${hint}`} stack
            diverge={{ left: (sides(r)[0] / top) * 100, right: (sides(r)[1] / top) * 100, leftColor: DOWN, rightColor: UP }}
            valueText={r.lines > r.no_labor ? signed(r.new_min - r.sap_min, t) : "—"}
            sub={r.note} onClick={r.open} />
        ))}
      </ul>
    </section>
  );
}

export default function PlanAnalysis({ data, loading, range, today, nameOf, onUnit, onProduct, onWaiting, empty }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const T = (k) => t(`production.planReq.an.${k}`);
  if (loading || !data) {
    return (
      <div className="space-y-4" aria-busy>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonBlock key={i} className="h-[142px] rounded-xl" />)}
        </div>
        <SkeletonBlock className="h-[320px] rounded-2xl" />
      </div>
    );
  }
  const lines = (n) => T("nLines").replace("{n}", num(n));
  const units = [...data.units]       // as the list under it: the biggest change of work first
    .sort((x, y) => Math.abs(y.new_min - y.sap_min) - Math.abs(x.new_min - x.sap_min) || y.lines - x.lines)
    .map((u) => ({ ...u, key: u.id, label: nameOf(u.id), note: lines(u.lines), open: () => onUnit(u.id) }));
  const goods = data.products.map((p) => ({
    ...p, label: tx(p.name || p.sap_code || p.key),
    note: T("times").replace("{n}", num(p.times)), open: () => onProduct(p),
  }));
  return (
    <div className="space-y-4">
      <Tiles a={data} onWaiting={onWaiting} />
      {data.total.lines === 0 ? (
        <section className="rounded-2xl px-4 text-center" style={card}>{empty}</section>
      ) : (<>
        <DayChart days={data.days} range={range} today={today} />
        {/* one brigadir is no ranking: the products take the row */}
        <div className={`grid grid-cols-1 gap-4 ${units.length > 1 ? "xl:grid-cols-2" : ""}`}>
          {units.length > 1 && <Ranking title={T("byUnit")} rows={units} hint={T("unitHint")} />}
          <Ranking title={T("byProduct")} rows={goods} hint={T("productHint")}
            right={data.products_n > goods.length ? (
              <span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{goods.length} / {num(data.products_n)}</span>
            ) : undefined} />
        </div>
      </>)}
    </div>
  );
}
