/**
 * «Tahlil va statistika» (/technologists/analytics) — a manager's month: how
 * many readings, how many were off their standard and what share of the
 * judged ones that is, against the month before; warmer / colder / mixed; how
 * far the problems got; six months of it; the cameras ranked by how often they
 * were off. The arithmetic is the server's (`services/technologists.analyse`).
 * docs/technologists.md.
 */
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import { ChartColumn, CheckCircle2, Info, NotebookTabs, Repeat2, Siren, Snowflake } from "lucide-react";
import Layout from "../../components/layout/Layout";
import DayStepper from "../../components/ui/DayStepper";
import EmptyState from "../../components/ui/EmptyState";
import KPICard from "../../components/ui/KPICard";
import Pagination from "../../components/ui/Pagination";
import TableCard, { EmptyRow, SectionHead, Th } from "../../components/ui/DataTable";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import { Meter, SplitBar, SplitLegend } from "../../components/ui/Meter";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useLang } from "../../context/LangContext";
import { useChartTheme } from "../../hooks/useChartTheme";
import api from "../../utils/api";
import { tipBox } from "../../components/plan/planUtil";
import { Card, LoadFailed, usePlaceSections } from "./techShared";
import {
  API, fill, fmtDate, HUE, KIND_HUE, monthLabel, monthOf, NO_FILTERS, placeParams, STATUS_HUE, usePlace, useStandards,
  useT, useTechMeta,
} from "./techUtil";

const ISSUE_HUE = "#ef4444";
const RATE_HUE = "#3b82f6";
const pct = (v) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);
const signed = (v) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}`);

function Trend({ trend }) {
  const T = useT();
  const { t } = useLang();
  const { chartTheme, gridColor, labelColor } = useChartTheme();
  const cats = trend.map((m) => `${t(`cal.m${Number(m.month.slice(5, 7)) - 1}`).slice(0, 3)} ${m.month.slice(2, 4)}`);
  const options = {
    chart: { type: "line", toolbar: { show: false }, zoom: { enabled: false }, background: "transparent", fontFamily: "inherit" },
    theme: chartTheme,
    colors: [ISSUE_HUE, RATE_HUE],
    stroke: { width: [0, 3], curve: "smooth" },
    plotOptions: { bar: { columnWidth: "45%", borderRadius: 4 } },
    markers: { size: [0, 4] },
    dataLabels: { enabled: false },
    grid: { borderColor: gridColor, strokeDashArray: 3 },
    xaxis: { categories: cats, labels: { style: { colors: labelColor }, rotate: 0 }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: [
      { min: 0, forceNiceScale: true, labels: { style: { colors: labelColor }, formatter: (v) => Math.round(v) } },
      { opposite: true, min: 0, max: (mx) => Math.max(10, Math.ceil(mx / 10) * 10), labels: { style: { colors: labelColor }, formatter: (v) => `${Math.round(v)}%` } },
    ],
    legend: { show: false },
    tooltip: {
      shared: true, intersect: false,
      custom: ({ dataPointIndex }) => {
        const m = trend[dataPointIndex];
        if (!m) return "";
        return tipBox(monthLabel(t, m.month), [
          [T.aReadings, m.total],
          [T.aAssessed, m.assessed],
          [T.aIssues, m.issues, ISSUE_HUE],
          [T.aRate, pct(m.rate), RATE_HUE],
          [T.aClosed, pct(m.closed_rate)],
        ]);
      },
    },
  };
  return (
    <Card>
      <SectionHead icon={ChartColumn} title={T.aTrend} right={(
        <SplitLegend parts={[
          { key: "i", label: T.aIssues, color: ISSUE_HUE, text: "" },
          { key: "r", label: T.aRate, color: RATE_HUE, text: "" },
        ]} />
      )} />
      <div className="px-2 pt-2">
        <ReactApexChart className="apx-bare-tip" type="line" height={260} options={options}
          series={[
            { name: T.aIssues, type: "column", data: trend.map((m) => m.issues) },
            { name: T.aRate, type: "line", data: trend.map((m) => m.rate ?? 0) },
          ]} />
      </div>
    </Card>
  );
}

function Split({ icon, title, parts }) {
  const sum = parts.reduce((a, p) => a + p.value, 0);
  return (
    <Card>
      <SectionHead icon={icon} title={title} right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{sum}</span>} />
      <div className="p-4 space-y-2.5">
        <SplitBar parts={parts} height={10} />
        <SplitLegend parts={parts} />
      </div>
    </Card>
  );
}

export default function TechAnalytics() {
  const T = useT();
  const { t } = useLang();
  const P = usePlace();
  const meta = useTechMeta();
  const std = useStandards();
  const today = meta.data?.now?.date;
  const [picked, setMonth] = useState("");
  const month = picked || monthOf(today);
  const [filters, setFiltersState] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const setFilters = (f) => { setFiltersState(f); setPage(1); };
  const manager = !!meta.data?.manager;
  const q = useQuery({
    queryKey: ["tech", "analytics", { month, ...filters, page }],
    queryFn: () => api.get(`${API}/analytics`, { params: { month, ...placeParams(filters), page } }).then((r) => r.data),
    enabled: !!month && manager,
    placeholderData: keepPreviousData,
  });
  const sections = usePlaceSections({ filters, setFilters, places: std.data?.places });
  const d = q.data;
  const c = d?.current;
  const prevName = d ? monthLabel(t, d.previous_month) : "";

  const kinds = useMemo(() => (c ? ["warmer", "colder", "mixed"].map((k) => ({
    key: k, label: T[`k_${k}`], value: c[k], color: KIND_HUE[k],
  })) : []), [c, T]);
  const statuses = useMemo(() => (c ? ["open", "submitted", "closed"].map((k) => ({
    key: k, label: T[`s_${k}`], value: c[k], color: STATUS_HUE[k],
  })) : []), [c, T]);

  if (meta.isLoading) return <Layout title={t("nav.techAnalytics")}><SkeletonBlock className="h-96 rounded-2xl" /></Layout>;
  if (meta.isError) return <Layout title={t("nav.techAnalytics")}><LoadFailed onRetry={meta.refetch} /></Layout>;
  if (!manager) {
    return (
      <Layout title={t("nav.techAnalytics")}>
        <Card><EmptyState title={T.aManagerOnly} message="" showUploadLink={false} icon={ChartColumn} /></Card>
      </Layout>
    );
  }

  let body;
  if (q.isError) body = <LoadFailed onRetry={q.refetch} />;
  else if (!d) body = <div className="space-y-3"><SkeletonBlock className="h-28 rounded-2xl" /><SkeletonBlock className="h-72 rounded-2xl" /></div>;
  else {
    const delta = d.delta;
    const rateDelta = delta.rate_points;
    // More problems is worse, fewer better — each figure judged by its own move.
    const hueOf = (v) => (v == null || v === 0 ? "var(--text-3)" : v > 0 ? HUE.red : HUE.green);
    const deltaHue = hueOf(rateDelta);
    const pageSize = 50;
    body = (
      <div className="space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KPICard label={T.aReadings} value={c.total} icon={NotebookTabs}
            sub={c.without_standard ? fill(T.aNoStd, { n: c.without_standard }) : `${T.aAssessed}: ${c.assessed}`} />
          <KPICard label={T.aIssues} value={c.issues} icon={Siren}
            sub={<span style={{ color: hueOf(delta.issues_absolute) }}>{signed(delta.issues_absolute)} {fill(T.aVsPrev, { m: prevName })}</span>} />
          <KPICard label={T.aRate} value={pct(c.rate)} icon={Snowflake}
            sub={<span style={{ color: deltaHue }}>{signed(rateDelta)} {T.aPp} {fill(T.aVsPrev, { m: prevName })}</span>}>
            <Meter value={c.rate} color={RATE_HUE} label={`${T.aRate} ${pct(c.rate)}`} />
          </KPICard>
          <KPICard label={T.aClosed} value={pct(c.closed_rate)} icon={CheckCircle2}
            sub={`${c.closed} / ${c.issues} · ${T.aRepeated}: ${d.repeated_cameras}`}>
            <Meter value={c.closed_rate} color={HUE.green} label={`${T.aClosed} ${pct(c.closed_rate)}`} />
          </KPICard>
        </div>
        <div className="grid md:grid-cols-2 gap-3">
          <Split icon={Snowflake} title={T.aKinds} parts={kinds} />
          <Split icon={Siren} title={T.aStatuses} parts={statuses} />
        </div>
        <Trend trend={d.trend} />
        <TableCard icon={Repeat2} title={T.aCams}
          right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
            {T.aRepeated}: <b style={{ color: d.repeated_cameras ? HUE.red : "var(--text-1)" }}>{d.repeated_cameras}</b> · {T.aRepeatedSub}
          </span>}
          maxHeight="60vh">
          <thead>
            <tr>
              <Th label={T.camera} /><Th label={T.aReadings} align="right" /><Th label={T.aIssues} align="right" />
              <Th label={T.aRate} align="right" /><Th label={T.aDays} align="right" /><Th label={T.aFirst} />
              <Th label={T.aLast} /><Th label={`${T.aIssues} · ${T.aPrev}`} align="right" />
            </tr>
          </thead>
          <tbody>
            {d.cameras.length ? d.cameras.map((cam) => {
              const cur = cam.current;
              return (
                <tr key={[cam.department, cam.block, cam.floor, cam.camera].join("|")}>
                  <td className="px-3 py-2 max-w-[320px] truncate" title={P.label(cam)}>{P.label(cam)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cur.total}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold"
                    style={{ color: cur.issues ? `color-mix(in srgb, ${HUE.red} 75%, var(--text-1))` : "var(--text-4)" }}>{cur.issues}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(cur.rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums"
                    style={{ color: cur.problem_days >= 2 ? `color-mix(in srgb, ${HUE.red} 75%, var(--text-1))` : undefined }}>{cur.problem_days}</td>
                  <td className="px-3 py-2 tabular-nums">{cur.first_problem ? fmtDate(cur.first_problem) : "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{cur.last_problem ? fmtDate(cur.last_problem) : "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-2)" }}>{cam.previous.issues}</td>
                </tr>
              );
            }) : <EmptyRow colSpan={8}><span className="text-sm" style={{ color: "var(--text-3)" }}>{T.aNone}</span></EmptyRow>}
          </tbody>
        </TableCard>
        <Pagination page={page} pageCount={Math.ceil(d.cameras_total / pageSize)} total={d.cameras_total} pageSize={pageSize} onPage={setPage} />
        <Card>
          <SectionHead icon={Info} title={T.aHow} />
          <p className="px-4 py-3 text-xs leading-relaxed" style={{ color: "var(--text-2)" }}>{T.aHowText}</p>
        </Card>
      </div>
    );
  }

  return (
    <Layout title={t("nav.techAnalytics")}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {month && <DayStepper month value={`${month}-01`} max={today} onChange={(v) => { setMonth(v.slice(0, 7)); setPage(1); }} />}
        <FilterPanel sections={sections} />
      </div>
      {body}
    </Layout>
  );
}
