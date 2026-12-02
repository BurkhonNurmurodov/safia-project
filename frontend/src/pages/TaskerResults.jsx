/**
 * «Tasker natijalari» (/tasker-results, 2026-12-02) — ONE Tasker department's
 * КРУ score day by day over a month. Concept: the month is the page — the
 * department and the cells it inspects head the card, the month's average and
 * the days it was inspected answer first, and the days run as one connected
 * line against the dashed line of their own average.
 *
 * The score is the server's (`services/tasker_results.py`, docs/tasker.md):
 * the shift the department's cells in the filters belong to decides which КРУ
 * cards are read; both shifts → their mean. A day with no inspection has no dot.
 *
 * A month or department switch answers at once (2026-12-02, the operator: the
 * old month stood until the new one loaded, and the arrow read as broken):
 * the chart takes the NEW month's days on its axis, the two figures turn to
 * placeholders, a soft band sweeps the days while Tasker is read, and the
 * line rises in when they land.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import { Building2, ChartSpline, Layers, UserCog } from "lucide-react";
import Layout from "../components/layout/Layout";
import Button from "../components/ui/Button";
import CellLink from "../components/ui/CellLink";
import DayStepper from "../components/ui/DayStepper";
import EmptyState from "../components/ui/EmptyState";
import { Meter } from "../components/ui/Meter";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useChartTheme } from "../hooks/useChartTheme";
import useElementWidth from "../hooks/useElementWidth";
import { usePersistentState } from "../hooks/usePersistentState";
import { ticksForWidth } from "../utils/chartRange";
import { useTranslit } from "../utils/transliterate";
import api from "../utils/api";
import { TXT, fill } from "./taskerResultsText";

const NO_PARAMS = {};
const ALL = "__all__";
// One hue per thing on the card, worn wherever it appears.
const LINE_HUE = "#3b82f6";   // the department's days
const AVG_HUE = "#f97316";    // the month's average
const DAYS_HUE = "#a855f7";   // the days it was inspected
const MISS_HUE = "#ef4444";   // a day with no inspection — task 4's fail
// Its stripe: the alpha in the colour — Apex paints a stripe's `opacity` only
// after the rise-in, so it flashed solid red while the line drew.
const MISS_FILL = "rgba(239,68,68,0.14)";
// The plot inside the 300px chart: clear of the % labels and the day numbers.
const SCAN_BOX = { left: 48, right: 12, top: 31, bottom: 51 };

const pad = (n) => String(n).padStart(2, "0");
const localIso = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
// Every day of a month ("YYYY-MM-01") — the chart's axis before its scores land.
const daysOf = (month) => {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month.slice(0, 8)}${pad(i + 1)}`);
};
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function TaskerResults() {
  const { lang } = useLang();
  const T = TXT[lang] || TXT.uz;
  const { tl, tx } = useTranslit();
  const loc = lang === "en" ? "en-US" : "ru-RU";
  const pct = (v) => (v == null ? "—" : `${Number(v).toLocaleString(loc, { maximumFractionDigits: 1 })}%`);

  const factorySection = useFactorySection();
  const params = useFactoryParams(NO_PARAMS);
  const deptQ = useQuery({
    queryKey: ["tasker-results-depts", params],
    queryFn: () => api.get("/api/tasker-results/departments", { params }).then((r) => r.data),
  });
  const all = useMemo(() => deptQ.data?.departments || [], [deptQ.data]);

  const [shiftPick, setShift] = usePersistentState("taskerResults.shift", null);
  const [brigPick, setBrig] = usePersistentState("taskerResults.brigs", []);
  const [deptPick, setDept] = usePersistentState("taskerResults.dept", null);
  const today = localIso(new Date());
  const thisMonth = `${today.slice(0, 8)}01`;
  const [monthPick, setMonth] = useState(null);       // a past month's first day; null = this one
  const month = monthPick || thisMonth;

  // ── the cascade: plant (server) → shift → brigadir → department ──────────
  const cells = useMemo(() => all.flatMap((d) => d.cells), [all]);
  const shifts = useMemo(() => [...new Set(cells.map((c) => c.shift))].sort(), [cells]);
  const shift = shifts.includes(shiftPick) ? shiftPick : null;
  const brigOpts = useMemo(() => {
    const seen = new Map();
    cells.forEach((c) => { if (c.unit_id && (shift == null || c.shift === shift)) seen.set(c.unit_id, c.unit || `#${c.unit_id}`); });
    return [...seen].map(([id, name]) => ({ id, name: tl(name) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [cells, shift, tl]);
  const brig = useMemo(() => (Array.isArray(brigPick) ? brigPick : []).filter((id) => brigOpts.some((b) => b.id === id)), [brigPick, brigOpts]);
  const depts = useMemo(() => all
    .map((d) => ({ ...d, scoped: d.cells.filter((c) => (shift == null || c.shift === shift) && (!brig.length || brig.includes(c.unit_id))) }))
    .filter((d) => d.scoped.length)
    .sort((a, b) => tx(a.name).localeCompare(tx(b.name))), [all, shift, brig, tx]);
  const dept = depts.find((d) => d.id === deptPick) || depts[0] || null;
  // Whose cards: the shift(s) of the department's cells the filters leave.
  const deptShifts = dept ? [...new Set(dept.scoped.map((c) => c.shift))].sort() : [];
  const shiftParam = deptShifts.length === 1 ? deptShifts[0] : undefined;

  const monthQ = useQuery({
    queryKey: ["tasker-results-month", dept?.id, month, shiftParam, params.factory],
    enabled: !!dept,
    queryFn: () => api.get("/api/tasker-results/month", {
      params: { ...params, branch: dept.id, month, ...(shiftParam ? { shift: shiftParam } : {}) },
    }).then((r) => r.data),
  });

  // ── the filter bar ──────────────────────────────────────────────────────
  const nameOf = (id) => brigOpts.find((b) => b.id === id)?.name || `#${id}`;
  const brigName = brig.map(nameOf).join(", ");
  const narrowed = (x, n) => (x ? fill(T.narrowedBy, { x, n }) : null);
  const sections = [];
  if (factorySection) sections.push(factorySection);
  if (shifts.length > 1) {
    sections.push({
      key: "shift", icon: Layers, label: T.fShift, active: shift != null,
      display: shift ? fill(T.shiftN, { n: shift }) : "", onClear: () => setShift(null),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={shift ?? ALL}
          opts={[{ value: ALL, label: T.allShifts }, ...shifts.map((s) => ({ value: s, label: fill(T.shiftN, { n: s }) }))]}
          onChange={(v) => setShift(v === ALL ? null : Number(v))} />
      ),
    });
  }
  sections.push({
    key: "brig", icon: UserCog, label: T.fBrig, active: brig.length > 0,
    display: brigName, onClear: () => setBrig([]),
    render: () => (
      <OptsFilter searchable opts={brigOpts.map((b) => b.id)} sel={brig} onChange={setBrig} render={nameOf}
        note={narrowed(shift && fill(T.shiftN, { n: shift }), brigOpts.length)} />
    ),
  });
  sections.push({
    key: "dept", icon: Building2, label: T.fDept, pinned: true,
    active: dept != null, display: dept ? tx(dept.name) : "",
    render: ({ close } = {}) => (
      <PickFilter searchable close={close} value={dept?.id ?? null}
        note={narrowed(brigName || (shift && fill(T.shiftN, { n: shift })), depts.length)}
        empty={(shift != null || brig.length) ? (
          <div className="text-center py-1">
            <p className="text-xs mb-2" style={{ color: "var(--text-3)" }}>{T.noneInScope}</p>
            <Button size="sm" variant="secondary" onClick={() => { setShift(null); setBrig([]); }}>{T.widen}</Button>
          </div>
        ) : null}
        opts={depts.map((d) => ({ value: d.id, label: tx(d.name) }))}
        onChange={setDept} />
    ),
  });

  // ── the body ────────────────────────────────────────────────────────────
  let body;
  if (deptQ.isLoading) {
    body = <SkeletonBlock className="h-96 rounded-2xl" />;
  } else if (deptQ.isError) {
    body = <Failed title={T.loadFail} T={T} onRetry={() => deptQ.refetch()} />;
  } else if (!all.length) {
    body = <Card><EmptyState icon={Building2} title={T.noDepts} message="" showUploadLink={false} height="h-64" /></Card>;
  } else if (!dept) {
    body = (
      <Card>
        <EmptyState icon={Building2} title={T.noneInScope} message="" showUploadLink={false} height="h-64"
          action={<Button variant="secondary" onClick={() => { setShift(null); setBrig([]); }}>{T.widen}</Button>} />
      </Card>
    );
  } else {
    body = <MonthCard T={T} tx={tx} pct={pct} dept={dept} shifts={deptShifts} q={monthQ} month={month} />;
  }

  return (
    <Layout title={T.title}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <DayStepper month value={month} max={today}
            onChange={(s) => setMonth(s >= thisMonth ? null : s)} />
          <FilterPanel sections={sections} />
        </div>
        {body}
      </div>
    </Layout>
  );
}

function Card({ children }) {
  return <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>{children}</div>;
}

function Failed({ title, T, onRetry }) {
  return (
    <Card>
      <EmptyState tone="danger" title={title} message="" showUploadLink={false} height="h-56"
        action={<Button variant="secondary" size="sm" onClick={onRetry}>{T.retry}</Button>} />
    </Card>
  );
}

// ── the month: the department, its answer, its days ─────────────────────────
function MonthCard({ T, tx, pct, dept, shifts, q, month }) {
  const [ref, width] = useElementWidth();
  const { chartTheme, gridColor, labelColor, cardBg } = useChartTheme();
  const data = q.data;
  const loading = q.isPending && !q.isError;
  const frame = useMemo(() => daysOf(month), [month]);
  const days = data?.days || frame;
  const n = days.length;
  const scores = data?.scores || {};
  const points = days.flatMap((d, i) => (scores[d] != null ? [[i + 1, scores[d]]] : []));
  const avg = data?.average ?? null;
  const missed = data ? Math.max(0, data.elapsed - data.scored) : 0;
  const reason = q.error?.response?.data?.detail_raw?.reason;
  // Past days with no inspection: a faint red stripe where the dot is missing.
  const misses = days.flatMap((d, i) => (data && d < data.today && scores[d] == null ? [i + 1] : []));

  // Every day is a tick; when they do not fit, every s-th one is named.
  const fit = ticksForWidth(width, n, 28, 31);
  const step = fit ? Math.ceil((n - 1) / Math.max(1, fit - 1)) : 1;

  const options = {
    chart: { type: "area", toolbar: { show: false }, background: "transparent", zoom: { enabled: false },
      animations: { enabled: !still(), speed: 450, animateGradually: { enabled: false } }, fontFamily: "inherit" },
    theme: chartTheme,
    colors: [LINE_HUE],
    stroke: { width: 2.5, curve: "straight" },
    fill: { type: "solid", opacity: 0.1 },
    markers: { size: 4, strokeWidth: 2, strokeColors: cardBg, hover: { size: 6 } },
    dataLabels: { enabled: false },
    xaxis: {
      type: "numeric", min: 1, max: Math.max(2, n), tickAmount: Math.max(1, n - 1),
      labels: { rotate: 0, hideOverlappingLabels: false, style: { colors: labelColor, fontSize: "11px" },
        formatter: (v) => { const d = Math.round(v); return (d - 1) % step === 0 ? String(d) : ""; } },
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false }, crosshairs: { show: false },
    },
    yaxis: { min: 0, max: 100, tickAmount: 4,
      labels: { style: { colors: labelColor, fontSize: "11px" }, formatter: (v) => `${Math.round(v)}%` } },
    grid: { borderColor: gridColor, strokeDashArray: 3, padding: { left: 4, right: 12 } },
    annotations: {
      yaxis: avg != null ? [{ y: avg, borderColor: AVG_HUE, borderWidth: 2, strokeDashArray: 6 }] : [],
      xaxis: misses.map((d) => ({ x: Math.max(1, d - 0.4), x2: Math.min(n, d + 0.4), fillColor: MISS_FILL, opacity: 1, borderColor: "transparent" })),
    },
    tooltip: {
      x: { formatter: (v) => { const d = days[Math.round(v) - 1]; return d ? `${d.slice(8)}.${d.slice(5, 7)}` : ""; } },
      y: { formatter: (v) => pct(v) },
    },
    legend: { show: false },
  };

  const byShift = shifts.map((s) => [s, dept.scoped.filter((c) => c.shift === s)]);

  return (
    <Card>
      <div className="@container px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start @2xl:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{tx(dept.name)}</h2>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {byShift.map(([s, cs]) => (
                <div key={s} className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium" style={{ color: "var(--text-3)" }}>{fill(T.shiftN, { n: s })}</span>
                  {cs.map((c) => (
                    <CellLink key={c.id} id={c.id} className="font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded-md"
                      style={{ background: "var(--bg-inner)", color: "var(--text-1)" }}>{c.code}</CellLink>
                  ))}
                </div>
              ))}
            </div>
          </div>
          {!q.isError && <div className="flex flex-wrap gap-x-6 @2xl:gap-x-8 gap-y-3 shrink-0">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--text-3)" }}>
                <span aria-hidden className="w-5 border-t-2 border-dashed" style={{ borderColor: AVG_HUE }} />
                {T.avg}
              </div>
              <div className="mt-1 text-[32px] leading-none font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
                {loading ? <SkeletonBlock className="h-8 w-24 rounded-lg" /> : pct(avg)}
              </div>
            </div>
            <div className="min-w-[160px]">
              <div className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--text-3)" }}>
                <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ background: DAYS_HUE }} />
                {T.days}
              </div>
              <div className="mt-1 text-[22px] leading-none font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
                {data ? <>{data.scored}<span className="text-base font-medium" style={{ color: "var(--text-3)" }}> / {data.elapsed}</span></>
                  : <SkeletonBlock className="h-[22px] w-16 rounded-md" />}
              </div>
              <div className="mt-2">
                {data ? <Meter value={data.elapsed ? (100 * data.scored) / data.elapsed : null} color={DAYS_HUE}
                  label={`${T.days}: ${data.scored} / ${data.elapsed}`} />
                  : <SkeletonBlock className="h-1.5 w-full rounded-full" />}
              </div>
              <p className="mt-1.5 text-xs h-4 tabular-nums flex items-center gap-1.5" style={{ color: "var(--status-bad)" }}>
                {missed > 0 && <><span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ background: MISS_HUE, opacity: 0.35 }} />{fill(T.daysLeft, { n: missed })}</>}
              </p>
            </div>
          </div>}
        </div>
      </div>
      <div ref={ref} className="px-2 pt-2 pb-3">
        {q.isError ? (
          <EmptyState tone="danger" icon={ChartSpline} showUploadLink={false} height="h-[300px]" message=""
            title={reason === "no_token" ? T.noToken : reason ? T.taskerFail : T.loadFail}
            action={<Button variant="secondary" size="sm" onClick={() => q.refetch()}>{T.retry}</Button>} />
        ) : loading || points.length ? (
          <div className="relative" aria-busy={loading || undefined}>
            {/* A new key per month and per landing: the frame mounts at once, the line rises in fresh. */}
            <ReactApexChart key={`${dept.id}|${month}|${shifts.join()}|${loading ? "frame" : "days"}`}
              type="area" height={300} options={options}
              series={[{ name: T.score, data: loading ? [] : points }]} />
            {loading && (
              <div aria-hidden className="absolute overflow-hidden pointer-events-none" style={SCAN_BOX}>
                <span className="tr-scan" />
              </div>
            )}
          </div>
        ) : (
          <EmptyState icon={ChartSpline} title={T.noScores} message="" showUploadLink={false} height="h-[300px]" />
        )}
      </div>
    </Card>
  );
}
