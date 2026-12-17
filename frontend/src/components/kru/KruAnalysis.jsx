import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import { CalendarRange, LayoutDashboard, MessageSquareText } from "lucide-react";
import KPICard from "../ui/KPICard";
import { Meter, RankRow, SplitBar, SplitLegend } from "../ui/Meter";
import { SectionHead } from "../ui/DataTable";
import EmptyState from "../ui/EmptyState";
import Button from "../ui/Button";
import { SkeletonBlock } from "../ui/Skeleton";
import api from "../../utils/api";
import { useTranslit } from "../../utils/transliterate";
import { useChartTheme } from "../../hooks/useChartTheme";
import useElementWidth from "../../hooks/useElementWidth";
import { ticksForWidth, axisLabelPx } from "../../utils/chartRange";
import { CATEGORY_COLORS, FOLD_COLOR } from "../../utils/chartPalette";
import { tipBox, esc } from "../plan/planUtil";
import { fill } from "../../pages/kruText";
import { BANDS, TARGET, bandColor, bucketize, filterParams, fmtDay, fmtPct, inkOn, isFiltered } from "./kruUtil";
import KruAuditMap from "./KruAuditMap";
import KruUnits from "./KruUnits";

/**
 * «Tahlil» — the chart for each question the page is asked, in reading order:
 *
 *   tiles     are we on target? — the average (the places' averages
 *             averaged) on a meter against the KPI line, and the period
 *             before · how many audits, how many minuses · the places split
 *             by their average (ONE bar)
 *   map       where and when — every audit as a dot on its day, per place,
 *             weakest first (`KruAuditMap`, the page's concept)
 *   units     who — each unit's places as a strip of dots around the unit's
 *             average (`KruUnits`) · why — the minus reasons as a Pareto:
 *             most repeated first, each with the share of all minuses
 *             reached by it and those above it
 *   trend     is it getting better — the average per day (week, month) as
 *             a line of points in their band's colour against the KPI line,
 *             on an axis starting below its lowest point (a column from zero
 *             drew 85 and 95 alike) · which
 *             checklist sections the minuses fall in, as a treemap (a whole
 *             of many parts — a donut stops reading past seven)
 *
 * Every mark opens what it counts: a dot, a reason, a section → «Ro'yxat»
 * filtered to it; a unit narrows the page.
 */

const card = "rounded-2xl overflow-hidden min-w-0";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const base = { fontFamily: "inherit", toolbar: { show: false }, background: "transparent",
  animations: { enabled: false }, zoom: { enabled: false }, selection: { enabled: false } };

export default function KruAnalysis({ period, f, T, onOpen, onNarrow, onClearAll }) {
  const { tx } = useTranslit();
  const { chartTheme, gridColor, labelColor, legendColor, cardBg } = useChartTheme();
  const [trendRef, trendW] = useElementWidth();

  const params = { ...period, ...filterParams(f) };
  const { data: A, isLoading, isError, refetch } = useQuery({
    queryKey: ["kru-analysis", params],
    queryFn: () => api.get("/api/kru-audits/analysis", { params }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });
  const trend = useMemo(() => (A ? bucketize(A.trend, period.date_from, period.date_to) : null),
    [A, period.date_from, period.date_to]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-[132px] rounded-xl" />)}
        </div>
        <SkeletonBlock className="h-96 rounded-2xl" />
      </div>
    );
  }
  if (isError) {
    return <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => refetch()}>{T.retry}</Button>} />;
  }
  if (!A.audits) {
    const filtered = isFiltered(f);
    return <EmptyState title={filtered ? T.noMatch : T.noData} message="" showUploadLink={false}
      action={filtered ? <Button size="lg" variant="secondary" onClick={onClearAll}>{T.clearAll}</Button> : null} />;
  }

  // ── tiles ──────────────────────────────────────────────────────────────
  const delta = A.prev_avg != null && A.avg != null ? Math.round((A.avg - A.prev_avg) * 10) / 10 : null;
  const deltaNode = delta == null
    ? <span style={{ color: "var(--text-3)" }}>{T.noPrev}</span>
    : <span className="tabular-nums" style={{ color: delta > 0 ? "var(--status-ok)" : delta < 0 ? "var(--status-bad)" : "var(--text-3)" }}>
        {fill(T.vsPrev, { d: `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${Math.abs(delta)}` })}
      </span>;
  const bandParts = BANDS.map((b) => ({ key: b.key, label: T.bands[b.key], value: A.bands[b.key] || 0, color: b.color }));
  const pass = (A.bands.a90 || 0) + (A.bands.a80 || 0);
  const perAudit = A.audits ? Math.round((A.minuses / A.audits) * 10) / 10 : null;

  // ── the trend ──────────────────────────────────────────────────────────
  const pts = trend.points;
  const labels = pts.map((p) => (trend.grain === "month" ? p.key.slice(5, 7) + "." + p.key.slice(2, 4) : fmtDay(p.key).slice(0, 5)));
  const trendTitle = trend.grain === "month" ? T.trendMonth : trend.grain === "week" ? T.trendWeek : T.trendDay;
  // A score is read against 80, not against 0: a column from zero drew 85 and
  // 95 as the same bar. So the average is a LINE on an axis starting below the
  // lowest point, each point in its band's colour; a day with no audit has no
  // point, never a zero.
  //
  // …but the line carries on across it (the operator, 2026-12-17: a Sunday
  // between two scored days broke the trend in two). ApexCharts has no «connect
  // nulls», so a second series holds only those stretches — the straight line
  // between the two scored neighbours, read at each empty day — dotted and with
  // no markers, so nothing reads as a score that day. Empty days before the
  // first or after the last audit stay empty: there is nothing to bridge to.
  const bridge = pts.map(() => null);
  let lastScored = -1;
  pts.forEach((p, i) => {
    if (p.avg == null) return;
    if (lastScored >= 0 && i - lastScored > 1) {
      const a = pts[lastScored].avg;
      const step = (p.avg - a) / (i - lastScored);
      for (let k = lastScored; k <= i; k++) bridge[k] = a + step * (k - lastScored);
    }
    lastScored = i;
  });
  const bridged = bridge.some((v) => v != null);
  const vals = pts.map((p) => p.avg).filter((v) => v != null);
  const yMin = Math.max(0, Math.min(TARGET - 10, Math.floor((Math.min(...vals, TARGET) - 3) / 10) * 10));
  const onDay = (i) => {
    const p = pts[i];
    if (p?.avg != null && trend.grain === "day") onOpen({ day: p.key });
  };
  const trendOpts = {
    chart: { ...base, type: "line",
      events: { markerClick: (_e, _c, { dataPointIndex }) => onDay(dataPointIndex) } },
    theme: chartTheme,
    colors: [legendColor, legendColor],
    stroke: { width: 2, curve: "straight", dashArray: [0, 3] },
    markers: {
      // The bridge's markers are see-through: Apex still draws a 1px one where a
      // series resumes after a null, and its card-coloured stroke hollowed out
      // the real dot under it.
      size: [pts.length > 60 ? 3 : 5, 0], strokeWidth: 2, strokeColors: cardBg, hover: { sizeOffset: 2 },
      fillOpacity: [1, 0], strokeOpacity: [0.9, 0],
      discrete: pts.flatMap((p, i) => (p.avg == null ? [] : [{ seriesIndex: 0, dataPointIndex: i,
        fillColor: bandColor(p.avg), strokeColor: cardBg, size: pts.length > 60 ? 3 : 5 }])),
    },
    dataLabels: { enabled: false },
    legend: { show: false },
    xaxis: {
      categories: labels,
      tickAmount: ticksForWidth(trendW, labels.length, axisLabelPx(labels)),
      tickPlacement: "on",
      labels: { style: { colors: labelColor, fontSize: "10px" }, rotate: 0, hideOverlappingLabels: true, trim: false },
      axisBorder: { show: false }, axisTicks: { show: false },
      tooltip: { enabled: false }, crosshairs: { show: false },
    },
    yaxis: { min: yMin, max: 100, tickAmount: Math.max(2, Math.round((100 - yMin) / 10)),
      labels: { style: { colors: labelColor, fontSize: "10px" }, formatter: (v) => `${Math.round(v)}%` } },
    grid: { borderColor: gridColor, strokeDashArray: 3, padding: { left: 4, right: 8 } },
    annotations: { yaxis: [{ y: TARGET, borderColor: legendColor, strokeDashArray: 4, opacity: 0.7,
      label: { text: T.target, position: "left", textAnchor: "start", offsetX: 4, offsetY: -2, borderWidth: 0,
        style: { background: "transparent", color: legendColor, fontSize: "10px" } } }] },
    tooltip: {
      shared: false, intersect: false,
      custom: ({ dataPointIndex }) => {
        const p = pts[dataPointIndex];
        if (!p || p.avg == null) return "";
        const when = trend.grain === "week" ? fill(T.weekOf, { d: fmtDay(p.key) }) : trend.grain === "month" ? labels[dataPointIndex] : fmtDay(p.key);
        return tipBox(when, [[T.kAvg, fmtPct(p.avg), bandColor(p.avg)], [T.kAudits, String(p.n)]]);
      },
    },
  };

  // ── sections: a treemap, each tile a section sized by its minuses ─────
  const secs = A.sections || [];
  const secLabel = (s) => (s.name == null ? fill(T.otherN, { n: s.other }) : tx(s.name));
  const secColors = secs.map((s, i) => (s.name == null ? FOLD_COLOR : CATEGORY_COLORS[i % CATEGORY_COLORS.length]));
  const treeOpts = {
    chart: { ...base, type: "treemap",
      events: { dataPointSelection: (_e, _c, cfg) => {
        const s = secs[cfg.dataPointIndex];
        if (s?.name) onOpen({ task: [s.name] });
      } } },
    theme: chartTheme,
    colors: secColors,
    legend: { show: false },
    // «truncate», not Apex's default «scale»: a scaled label shrank to 6px on a small tile.
    plotOptions: { treemap: { distributed: true, enableShades: false, dataLabels: { format: "truncate" } } },
    stroke: { width: 2, colors: [cardBg] },
    dataLabels: { enabled: true, distributed: true,
      style: { fontSize: "13px", fontWeight: 600, colors: secColors.map(inkOn) },
      dropShadow: { enabled: false },
      formatter: (text, op) => `${text} · ${op.value}` },   // cut to its tile by «truncate»
    tooltip: { custom: ({ dataPointIndex }) => tipBox(esc(secLabel(secs[dataPointIndex])),
      [[T.kMinus, String(secs[dataPointIndex].minuses), secColors[dataPointIndex]]]) },
  };

  // ── reasons: a Pareto — each with the share of all minuses reached so far
  const qs = A.questions || [];
  const qMax = Math.max(1, ...qs.map((x) => x.minuses));
  let cum = 0;

  return (
    <div className="space-y-4">
      {/* ── tiles: from «are we on target?» to «how is it spread?» ─────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPICard label={T.kAvg} value={fmtPct(A.avg)} size="lg" sub={deltaNode}>
          <div className="mt-3"><Meter value={A.avg} target={TARGET} targetLabel={T.target} color={bandColor(A.avg)}
            label={`${T.kAvg} ${fmtPct(A.avg)}`} /></div>
        </KPICard>
        <KPICard label={T.kAudits} value={A.audits.toLocaleString("ru-RU")}
          sub={[fill(T.kAuditsSub, { n: A.map.length }), A.clean ? fill(T.kClean, { n: A.clean }) : null].filter(Boolean).join(" · ")} />
        <KPICard label={T.kMinus} value={A.minuses.toLocaleString("ru-RU")}
          sub={[perAudit != null && fill(T.kMinusSub, { n: perAudit }), A.top ? fill(T.kTop, { n: A.top }) : null].filter(Boolean).join(" · ")} />
        <KPICard label={T.kPass} value={pass} unit={fill(T.kPassOf, { n: A.places })}>
          <div className="mt-3 space-y-2">
            <SplitBar parts={bandParts} height={8} />
            <SplitLegend parts={bandParts} />
          </div>
        </KPICard>
      </div>

      {/* ── where and when: every audit on its day ─────────────────────── */}
      <KruAuditMap rows={A.map} from={period.date_from} to={period.date_to} T={T} onOpen={onOpen} />

      {/* ── who, and why ──────────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <KruUnits units={A.units} places={A.map} T={T} onNarrow={onNarrow} onOpen={onOpen} />
        <div className={card} style={cardStyle}>
          <SectionHead icon={MessageSquareText} title={T.reasonsTitle} subtitle={T.reasonsSub} />
          <ul>
            {qs.map((x) => {
              cum += x.minuses;
              return (
                <RankRow key={x.name} label={tx(x.name)} title={`${tx(x.name)} — ${fill(T.reasonsPlaces, { n: x.places })}`}
                  value={(x.minuses / qMax) * 100} valueText={x.minuses}
                  sub={fill(T.reasonsCum, { p: Math.round((cum / Math.max(1, A.minuses)) * 100) })}
                  color="var(--brand)" onClick={() => onOpen({ question: x.name })} />
              );
            })}
          </ul>
        </div>
      </div>

      {/* ── is it getting better · where in the checklist ───────────────── */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className={`${card} lg:col-span-7`} style={cardStyle}>
          <SectionHead icon={CalendarRange} title={trendTitle}
            subtitle={trend.grain === "day" ? `${T.trendSub}. ${T.trendClick}` : T.trendSub} />
          <div ref={trendRef} className="px-2 pb-2 apx-bare-tip">
            <ReactApexChart type="line" height={300} options={trendOpts}
              series={[{ name: T.kAvg, data: pts.map((p) => p.avg) },
                ...(bridged ? [{ name: T.kAvg, data: bridge }] : [])]} />
          </div>
        </div>
        <div className={`${card} lg:col-span-5`} style={cardStyle}>
          <SectionHead icon={LayoutDashboard} title={T.sectionsTitle} subtitle={T.sectionsSub} />
          <div className="px-2 pb-2 apx-bare-tip">
            {secs.length > 0 ? (
              <ReactApexChart type="treemap" height={300} options={treeOpts}
                series={[{ data: secs.map((s) => ({ x: secLabel(s), y: s.minuses })) }]} />
            ) : (
              <div className="h-[300px] grid place-items-center text-sm" style={{ color: "var(--text-3)" }}>—</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
