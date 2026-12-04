// «Brak hisoboti» → the period's cost over time: one bar per day (per week
// past three months, per month past two years — `foldTrend`), split into the
// records of a usual quantity and the ones `mark_unusual` flagged, so a day
// that rests on one row somebody should check is seen as exactly that.
import { useMemo } from "react";
import ReactApexChart from "react-apexcharts";
import { SectionHead } from "../ui/DataTable";
import { useChartTheme } from "../../hooks/useChartTheme";
import useElementWidth from "../../hooks/useElementWidth";
import { ticksForWidth, axisLabelPx } from "../../utils/chartRange";
import { bucketTick, bucketTitle } from "../../utils/trendBuckets";
import { useLang } from "../../context/LangContext";
import { useBT, useBrakFmt, foldTrend, dmy, fill, BRAND_HEX, UNUSUAL_HEX } from "./brakUtil";

const H = 380;

export default function BrakTrend({ trend }) {
  const T = useBT();
  const F = useBrakFmt();
  const { t } = useLang();
  const th = useChartTheme();
  const [ref, width] = useElementWidth();
  const { grain, points } = useMemo(() => foldTrend(trend || []), [trend]);
  const labels = useMemo(() => points.map((p) => bucketTick(p.d, grain)), [points, grain]);
  const any = points.some((p) => p.cost > 0);

  const series = useMemo(() => [
    { name: T.sOrdinary, data: points.map((p) => Math.max(0, p.cost - p.unusual)) },
    { name: T.sUnusual, data: points.map((p) => Math.min(p.unusual, p.cost)) },
  ], [points, T]);

  const options = {
    chart: {
      type: "bar", stacked: true, background: "transparent", toolbar: { show: false }, zoom: { enabled: false },
      animations: { enabled: false }, fontFamily: "inherit",
    },
    theme: th.chartTheme,
    colors: [BRAND_HEX, UNUSUAL_HEX],
    // the flagged part is hatched as well as coloured: it must read without colour
    fill: { type: ["solid", "pattern"], opacity: 1, pattern: { style: "slantedLines", width: 5, height: 5, strokeWidth: 2 } },
    plotOptions: { bar: { columnWidth: points.length > 45 ? "86%" : "68%", borderRadius: 2, borderRadiusApplication: "end", borderRadiusWhenStacked: "last" } },
    dataLabels: { enabled: false },
    stroke: { width: 0 },
    grid: { borderColor: th.gridColor, strokeDashArray: 3, padding: { left: 6, right: 6 } },
    legend: { labels: { colors: th.legendColor }, fontSize: "11px", position: "top", horizontalAlign: "left", markers: { size: 5 } },
    xaxis: {
      categories: labels,
      tickAmount: ticksForWidth(width, labels.length, axisLabelPx(labels)),
      tickPlacement: "on",
      labels: { style: { colors: th.labelColor, fontSize: "10px" }, rotate: 0, hideOverlappingLabels: true },
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false },
    },
    yaxis: {
      labels: {
        style: { colors: th.labelColor, fontSize: "10px" },
        formatter: (v) => Math.round(v / 1e6).toLocaleString("ru-RU"),
      },
    },
    tooltip: {
      theme: th.tooltipTheme, shared: true, intersect: false,
      x: { formatter: (_v, o) => {
        const p = points[o?.dataPointIndex];
        return p ? `${bucketTitle({ ...p, day: p.d }, grain, dmy, t)} · ${fill(T.recShort, { n: p.count.toLocaleString("ru-RU") })}` : "";
      } },
      y: { formatter: (v) => F.money(v) },
    },
    states: { active: { filter: { type: "none" } } },
  };

  const title = grain === "week" ? T.trendWeek : grain === "month" ? T.trendMonth : T.trendDay;
  return (
    <section className="rounded-2xl h-full flex flex-col" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead title={title}
        right={<span className="text-[11px] whitespace-nowrap" style={{ color: "var(--text-3)" }}>{T.mlnUnit}</span>} />
      <div ref={ref} className="px-2 pb-2 flex-1" style={{ minHeight: H + 8 }}>
        {!any
          ? <p className="px-3 py-16 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noData}</p>
          : <ReactApexChart type="bar" height={H} options={options} series={series} />}
      </div>
    </section>
  );
}
