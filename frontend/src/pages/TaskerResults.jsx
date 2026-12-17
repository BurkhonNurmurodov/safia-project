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
 *
 * KRU's own audits ride beside it (2026-12-02, the operator: the chart «was
 * meant to compare their own scores with KRU's actual scores»): KRU audits a
 * department 1–5 times a month, so its line joins few dots, in a hue of its
 * own with a dashed average of its own. Each line's average sits in its hue on
 * the chart and in the figures above it, and «Farq» is the one subtracted from
 * the other — computed from the two averages AS SHOWN, so the three numbers
 * add up by eye.
 *
 * The rounds run under the chart (2026-12-17, the operator: «Show missed
 * rounds» — Мясной Отдел's 16 Dec read 100 % with its whole first round
 * missing): one row per round, one square per day under that day's dot, set
 * by task 4's own rule — every card Tasker's list gives the department needs
 * an inspection — and the days a round was left out listed under it in words.
 */
import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import { ArrowDownUp, Building2, ChartSpline, CircleCheck, Layers, Loader2, UserCog } from "lucide-react";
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
import { useUrlScope } from "../hooks/useUrlScope";
import { idsParam, shiftParam } from "../utils/scopeLinks";
import { ticksForWidth } from "../utils/chartRange";
import { useTranslit } from "../utils/transliterate";
import api from "../utils/api";
import { tipBox } from "../components/plan/planUtil";
import { TXT, fill } from "./taskerResultsText";

const NO_PARAMS = {};
const ALL = "__all__";
// One hue per thing on the card, worn wherever it appears — a line and its
// dashed average share it.
const TASKER_HUE = "#3b82f6"; // the department's own Tasker score
const KRU_HUE = "#f97316";    // KRU's audits
const DAYS_HUE = "#a855f7";   // the days it was inspected
const MISS_HUE = "#ef4444";   // a day with no inspection — task 4's fail
// Its stripe: the alpha in the colour — Apex paints a stripe's `opacity` only
// after the rise-in, so it flashed solid red while the line drew.
const MISS_FILL = "rgba(239,68,68,0.14)";
// The plot inside the 300px chart: clear of the % labels and the day numbers.
const SCAN_BOX = { left: 48, right: 12, top: 31, bottom: 51 };
// A round's square under its day — task 4's verdict on it, the status palette:
// done is quieter than a miss, so the misses are what the eye finds.
const ROUND_FILL = {
  done: "rgba(34,197,94,0.5)", // every card of the round inspected
  part: "#eab308",             // some cards of it
  miss: "#ef4444",             // none of it
  open: "transparent",         // the shift is still running
};
const OPEN_EDGE = "#94a3b8";
const ROW_H = 12;              // a round's row in the strip
const ROW_GAP = 4;
const SHOWN_DAYS = 5;          // missed days listed before «more»

const pad = (n) => String(n).padStart(2, "0");
const localIso = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
// Every day of a month ("YYYY-MM-01") — the chart's axis before its scores land.
const daysOf = (month) => {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month.slice(0, 8)}${pad(i + 1)}`);
};
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// A link that opens this page on one MONTH, on the shift and the brigadirs a
// figure was read over (utils/scopeLinks.js `taskerResultsLink` — «Hisobotlar»'
// Tasker and KRU averages, 2026-12-03); none named means every one. The shift
// and the brigadirs are saved filters (`useUrlScope`); the month is the
// page's own state, taken from the same link (`linkedMonth`).
const linkMonth = (q) => {
  const m = q.get("month") || "";
  return /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : null;
};
const readLinkScope = (q) => (linkMonth(q) ? {
  "taskerResults.shift": shiftParam(q),
  "taskerResults.brigs": idsParam(q, "brig"),
} : null);

export default function TaskerResults() {
  // Above every saved filter: the link's scope is written before they read it.
  const [linkedMonth] = useState(() => linkMonth(new URLSearchParams(window.location.search)));
  useUrlScope(readLinkScope);
  const { lang } = useLang();
  const T = TXT[lang] || TXT.uz;
  const { tl, tx } = useTranslit();
  const loc = lang === "en" ? "en-US" : "ru-RU";
  const num = (v) => Number(v).toLocaleString(loc, { maximumFractionDigits: 1 });
  const pct = (v) => (v == null ? "—" : `${num(v)}%`);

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
  // a past month's first day; null = this one (a link may name one)
  const [monthPick, setMonth] = useState(() => (linkedMonth && linkedMonth < thisMonth ? linkedMonth : null));
  const month = monthPick || thisMonth;

  // ── the cascade: plant (server) → shift → brigadir → department ──────────
  // A filter with nothing else to choose is written down, never offered
  // (2026-12-08): one shift, one brigadir, one department — and a leader's or
  // a brigadir's own brigadir (`own`, the cells the server cut them to).
  const cells = useMemo(() => all.flatMap((d) => d.cells), [all]);
  const shifts = useMemo(() => [...new Set(cells.map((c) => c.shift))].sort(), [cells]);
  const shift = shifts.includes(shiftPick) ? shiftPick : null;
  const fixedBrig = useMemo(() => {
    const units = (pick) => [...new Map(cells.filter((c) => c.unit_id && pick(c)).map((c) => [c.unit_id, c.unit || `#${c.unit_id}`])).values()];
    const mine = units((c) => c.own);
    const every = units(() => true);
    if (mine.length) return mine.map(tl).join(", ");
    return every.length <= 1 ? (every.map(tl)[0] || "") : null;
  }, [cells, tl]);
  const brigOpts = useMemo(() => {
    const seen = new Map();
    cells.forEach((c) => { if (c.unit_id && (shift == null || c.shift === shift)) seen.set(c.unit_id, c.unit || `#${c.unit_id}`); });
    return [...seen].map(([id, name]) => ({ id, name: tl(name) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [cells, shift, tl]);
  const brig = useMemo(() => (fixedBrig != null || !Array.isArray(brigPick) ? [] : brigPick)
    .filter((id) => brigOpts.some((b) => b.id === id)), [fixedBrig, brigPick, brigOpts]);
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
    // A month whose KRU audits were never read is read from the panel behind
    // the answer — ask again until it lands.
    refetchInterval: (query) => (query.state.data?.kru?.status === "reading" ? 10000 : false),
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
  if (shifts.length === 1) {
    sections.push({ key: "shift", icon: Layers, label: T.fShift, static: true, display: fill(T.shiftN, { n: shifts[0] }) });
  } else if (shifts.length > 1) {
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
  if (fixedBrig != null) {
    if (fixedBrig) sections.push({ key: "brig", icon: UserCog, label: T.fBrig, static: true, display: fixedBrig });
  } else sections.push({
    key: "brig", icon: UserCog, label: T.fBrig, active: brig.length > 0,
    display: brigName, onClear: () => setBrig([]),
    render: () => (
      <OptsFilter searchable opts={brigOpts.map((b) => b.id)} sel={brig} onChange={setBrig} render={nameOf}
        note={narrowed(shift && fill(T.shiftN, { n: shift }), brigOpts.length)} />
    ),
  });
  if (all.length === 1) {
    sections.push({ key: "dept", icon: Building2, label: T.fDept, static: true, display: tx(all[0].name) });
  } else sections.push({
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
    body = <MonthCard T={T} tx={tx} pct={pct} num={num} dept={dept} shifts={deptShifts} q={monthQ} month={month} />;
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
function MonthCard({ T, tx, pct, num, dept, shifts, q, month }) {
  const [ref, width] = useElementWidth();
  // Where Apex drew the plot — the rounds' squares stand under its days.
  const [plot, setPlot] = useState(null);
  const onDraw = useCallback((ctx) => {
    const g = ctx?.w?.globals;
    if (!g || !(g.gridWidth > 0)) return;
    const next = { left: g.translateX, width: g.gridWidth };
    setPlot((p) => (p && Math.abs(p.left - next.left) < 0.5 && Math.abs(p.width - next.width) < 0.5 ? p : next));
  }, []);
  const { chartTheme, gridColor, labelColor, cardBg } = useChartTheme();
  const data = q.data;
  const loading = q.isPending && !q.isError;
  const frame = useMemo(() => daysOf(month), [month]);
  const days = data?.days || frame;
  const n = days.length;
  const scores = data?.scores || {};
  const points = days.flatMap((d, i) => (scores[d] != null ? [[i + 1, scores[d]]] : []));
  const avg = data?.average ?? null;
  // KRU's own audits: few days, the same arithmetic.
  const kru = data?.kru || null;
  const kScores = kru?.scores || {};
  const kPoints = days.flatMap((d, i) => (kScores[d] != null ? [[i + 1, kScores[d]]] : []));
  const kAvg = kru?.average ?? null;
  // The difference of the two averages AS SHOWN (one decimal), so it adds up by eye.
  const r1 = (v) => Math.round(v * 10) / 10;
  const gap = avg != null && kAvg != null ? r1(r1(avg) - r1(kAvg)) : null;
  const missed = data ? Math.max(0, data.elapsed - data.scored) : 0;
  const reason = q.error?.response?.data?.detail_raw?.reason;
  // Past days with no inspection: a faint red stripe where the dot is missing.
  const misses = days.flatMap((d, i) => (data && d < data.today && scores[d] == null ? [i + 1] : []));
  // Each day's owed cards against the inspected ones (task 4's rule).
  const rounds = data?.rounds || null;
  const owedOn = (d) => {
    const e = rounds?.days?.[d];
    if (!e) return null;
    const v = Object.values(e);
    const owed = v.reduce((a, x) => a + x.owed.length, 0);
    return { owed, done: owed - v.reduce((a, x) => a + x.missing.length, 0), open: v.some((x) => x.open) };
  };

  // Every day is a tick; when they do not fit, every s-th one is named.
  const fit = ticksForWidth(width, n, 28, 31);
  const step = fit ? Math.ceil((n - 1) / Math.max(1, fit - 1)) : 1;

  // An average's value printed on its own dashed line, in its hue — Tasker's
  // at the right edge, KRU's at the left, so two close averages never collide.
  const avgLine = (y, hue, side) => ({
    y, borderColor: hue, borderWidth: 2, strokeDashArray: 6,
    label: { text: pct(y), position: side, textAnchor: side === "left" ? "start" : "end",
      offsetX: side === "left" ? 4 : -4, borderColor: hue, borderRadius: 4,
      style: { color: "#fff", background: hue, fontSize: "11px", fontWeight: 600,
        padding: { left: 5, right: 5, top: 2, bottom: 2 } } },
  });

  const options = {
    chart: { type: "line", toolbar: { show: false }, background: "transparent", zoom: { enabled: false },
      animations: { enabled: !still(), speed: 450, animateGradually: { enabled: false } }, fontFamily: "inherit",
      events: { mounted: onDraw, updated: onDraw } },
    theme: chartTheme,
    colors: [TASKER_HUE, KRU_HUE],
    stroke: { width: [2.5, 2.5], curve: "straight" },
    fill: { type: "solid", opacity: [0.1, 1] },
    markers: { size: [4, 5], strokeWidth: 2, strokeColors: cardBg, hover: { size: 6 } },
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
      yaxis: [avg != null && avgLine(avg, TASKER_HUE, "right"), kAvg != null && avgLine(kAvg, KRU_HUE, "left")].filter(Boolean),
      xaxis: misses.map((d) => ({ x: Math.max(1, d - 0.4), x2: Math.min(n, d + 0.4), fillColor: MISS_FILL, opacity: 1, borderColor: "transparent" })),
    },
    // One box per day naming both scores — the nearest dot decides the day.
    tooltip: {
      shared: true, intersect: false,
      custom: ({ seriesIndex, dataPointIndex, w }) => {
        const x = w.globals.seriesX?.[seriesIndex]?.[dataPointIndex];
        const d = x != null ? days[Math.round(x) - 1] : null;
        if (!d) return "";
        const ob = owedOn(d);
        return tipBox(`${d.slice(8)}.${d.slice(5, 7)}`, [
          ["Tasker", pct(scores[d]), TASKER_HUE],
          [T.kName, pct(kScores[d]), KRU_HUE],
          ob && [T.rTip, `${ob.done} / ${ob.owed}`,
            ob.done === ob.owed ? ROUND_FILL.done : ob.open ? OPEN_EDGE : ROUND_FILL.miss],
        ]);
      },
    },
    legend: { show: false },
  };

  const byShift = shifts.map((s) => [s, dept.scoped.filter((c) => c.shift === s)]);
  const dash = (hue) => <span aria-hidden className="w-5 border-t-2 border-dashed" style={{ borderColor: hue }} />;
  const big = (node) => (loading ? <SkeletonBlock className="h-8 w-24 rounded-lg" /> : node);

  // KRU's figure: its average, or why there is none.
  let kSub = null;
  let kBusy = false;
  if (kru?.status === "reading") { kSub = T.kReading; kBusy = true; }
  else if (kru?.status === "no_login") kSub = T.kNoLogin;
  else if (kru?.status === "error") kSub = T.kFail;
  else if (kru && !kru.audits) kSub = T.kNone;
  else if (kru) kSub = fill(T.kAudits, { n: kru.audits });

  return (
    <Card>
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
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
        {!q.isError && (
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-10">
            <Figure label={T.tAvg} swatch={dash(TASKER_HUE)} sub={null}>{big(pct(avg))}</Figure>
            <Figure label={T.kAvg} swatch={dash(KRU_HUE)}
              sub={kSub} subIcon={kBusy && <Loader2 aria-hidden size={12} className="animate-spin shrink-0" />}>
              {loading || kBusy ? <SkeletonBlock className="h-8 w-24 rounded-lg" /> : pct(kAvg)}
            </Figure>
            <Figure label={T.gap} swatch={<ArrowDownUp aria-hidden size={13} style={{ color: "var(--text-3)" }} />}
              sub={gap == null ? null : gap > 0 ? T.gapUp : gap < 0 ? T.gapDown : T.gapEven}>
              {kBusy ? <SkeletonBlock className="h-8 w-24 rounded-lg" /> : big(gap == null ? "—" : (
                <>{gap > 0 ? "+" : gap < 0 ? "−" : ""}{num(Math.abs(gap))}
                  <span className="text-base font-medium ml-1" style={{ color: "var(--text-3)" }}>{T.pp}</span></>
              ))}
            </Figure>
            <div className="min-w-0 sm:min-w-[160px]">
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
          </div>
        )}
      </div>
      <div ref={ref} className="px-2 pt-2 pb-3">
        {q.isError ? (
          <EmptyState tone="danger" icon={ChartSpline} showUploadLink={false} height="h-[300px]" message=""
            title={reason === "no_token" ? T.noToken : reason ? T.taskerFail : T.loadFail}
            action={<Button variant="secondary" size="sm" onClick={() => q.refetch()}>{T.retry}</Button>} />
        ) : loading || points.length || kPoints.length ? (
          <>
          <div className="relative" aria-busy={loading || undefined}>
            {/* A new key per month and per landing: the frame mounts at once, the lines rise in fresh. */}
            <ReactApexChart key={`${dept.id}|${month}|${shifts.join()}|${loading ? "frame" : "days"}`}
              className="apx-bare-tip" type="line" height={300} options={options}
              series={[
                { name: "Tasker", type: "area", data: loading ? [] : points },
                { name: T.kName, type: "line", data: loading ? [] : kPoints },
              ]} />
            {loading && (
              <div aria-hidden className="absolute overflow-hidden pointer-events-none" style={SCAN_BOX}>
                <span className="tr-scan" />
              </div>
            )}
          </div>
          <RoundsStrip T={T} tx={tx} rounds={rounds} days={days} today={data?.today}
            shifts={data?.shifts || shifts} loading={loading}
            plot={plot || { left: SCAN_BOX.left, width: Math.max(0, width - 16 - SCAN_BOX.left - SCAN_BOX.right) }} />
          </>
        ) : (
          <EmptyState icon={ChartSpline} title={T.noScores} message="" showUploadLink={false} height="h-[300px]" />
        )}
      </div>
      {!q.isError && !loading && (points.length > 0 || kPoints.length > 0) && rounds?.status === "ok" && (
        <MissedRounds key={`${dept.id}|${month}`} T={T} tx={tx} rounds={rounds} shifts={data?.shifts || shifts} />
      )}
    </Card>
  );
}

// One shift-day's round: `done` · `part` · `miss` · `open` (the shift still
// running and the round not yet complete), or null when nothing of it is owed.
function roundState(entry, r) {
  if (!entry) return null;
  const pre = `${r}.`;
  const owed = entry.owed.filter((c) => c.startsWith(pre));
  if (!owed.length) return null;
  const miss = entry.missing.filter((c) => c.startsWith(pre));
  const kind = !miss.length ? "done" : entry.open ? "open" : miss.length === owed.length ? "miss" : "part";
  return { kind, owed, miss };
}

// The rounds each shift owes in the month, in order, named by the hour they
// start («09:30») — the card names' own — else «1-raund».
function roundRows(T, rounds, shifts) {
  const rows = [];
  shifts.map(String).forEach((s) => {
    const seen = new Set();
    Object.values(rounds?.days || {}).forEach((e) => (e[s]?.owed || []).forEach((c) => seen.add(Number(c[0]))));
    [...seen].sort().forEach((r) => rows.push({ s, r, label: rounds?.times?.[s]?.[r] || fill(T.rRound, { r }) }));
  });
  return rows;
}

const section = (card) => card.replace(/^\d+\.\s*/, "");

// One row per round, one square per day under the chart's own day — the
// strip is drawn in the chart's box, at the plot Apex measured (`plot`).
function RoundsStrip({ T, tx, rounds, days, today, shifts, loading, plot }) {
  if (loading) {
    return <div className="px-2 sm:px-3 pt-1"><SkeletonBlock className="h-[62px] w-full rounded-lg" /></div>;
  }
  if (!rounds) return null;
  const say = (text) => (
    <p className="px-2 sm:px-3 pt-1 text-xs" style={{ color: "var(--text-3)" }}>{text}</p>
  );
  if (rounds.status === "error") return say(T.rFail);
  if (rounds.status !== "ok") return say(T.rOld);
  const rows = roundRows(T, rounds, shifts);
  if (!rows.length) return say(T.rNone);

  const n = days.length;
  const span = Math.max(1, n - 1);
  const cellW = Math.max(4, Math.min(18, plot.width / span - 3));
  const xOf = (i) => plot.left + (i / span) * plot.width - cellW / 2;
  const groups = new Set(rows.map((x) => x.s)).size > 1;
  const capH = groups ? 14 : 0;
  // Each row's top: a shift's caption above its first round when two are read.
  const placed = [];
  for (let k = 0, y = 0; k < rows.length; k += 1) {
    const caption = groups && (k === 0 || rows[k - 1].s !== rows[k].s);
    if (caption) y += capH + (k ? ROW_GAP : 0);
    placed.push({ ...rows[k], top: y, caption });
    y += ROW_H + ROW_GAP;
  }
  const height = placed.length ? placed[placed.length - 1].top + ROW_H : 0;
  const bad = rounds.judged > 0 && rounds.full < rounds.judged;
  const legend = [["done", T.rDone], ["part", T.rPart], ["miss", T.rMiss], ["open", T.rOpen]];

  return (
    <div className="pt-1">
      <div className="px-2 sm:px-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <div className="text-xs font-medium" style={{ color: "var(--text-2)" }}>{T.rTitle}</div>
          <div className="text-[11px]" style={{ color: "var(--text-3)" }}>{T.rHint}</div>
        </div>
        <div className="text-xs font-semibold tabular-nums"
          style={{ color: bad ? "var(--status-bad)" : "var(--text-2)" }}>
          {fill(T.rFull, { n: rounds.full, m: rounds.judged })}
        </div>
      </div>
      <div className="px-2 sm:px-3 mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]" style={{ color: "var(--text-3)" }}>
        {legend.map(([k, label]) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-2.5 h-2.5 rounded-sm"
              style={{ background: ROUND_FILL[k], border: k === "open" ? `1.5px dashed ${OPEN_EDGE}` : undefined }} />
            {label}
          </span>
        ))}
      </div>
      <div className="relative mt-2" style={{ height }} role="img"
        aria-label={`${T.rTitle}: ${fill(T.rFull, { n: rounds.full, m: rounds.judged })}`}>
        {placed.map((row) => (
          <div key={`${row.s}.${row.r}`}>
            {row.caption && (
              <div className="absolute text-[10px] font-medium whitespace-nowrap"
                style={{ top: row.top - capH, left: plot.left, color: "var(--text-3)" }}>
                {fill(T.shiftN, { n: row.s })}
              </div>
            )}
            <div className="absolute text-[10px] leading-none tabular-nums text-right truncate"
              style={{ top: row.top + 1, left: 0, width: Math.max(0, plot.left - cellW / 2 - 5), color: "var(--text-3)" }}>
              {row.label}
            </div>
            {days.map((d, i) => {
              if (today && d > today) return null;
              const st = roundState(rounds.days?.[d]?.[row.s], row.r);
              const tip = st ? `${d.slice(8)}.${d.slice(5, 7)} · ${row.label} — ${st.owed.length - st.miss.length} / ${st.owed.length}`
                + (st.miss.length && st.kind !== "open" ? `: ${st.miss.map((c) => tx(section(c))).join(", ")}` : "") : undefined;
              return (
                <span key={d} title={tip} className="absolute rounded-[3px]"
                  style={{
                    top: row.top, left: xOf(i), width: cellW, height: ROW_H,
                    background: st ? ROUND_FILL[st.kind] : "var(--bg-inner)",
                    border: st?.kind === "open" ? `1.5px dashed ${OPEN_EDGE}` : undefined,
                  }} />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// The days a round was left out, newest first, in words — what the strip
// shows, readable on a phone where a square has no hover.
function MissedRounds({ T, tx, rounds, shifts }) {
  const [all, setAll] = useState(false);
  const two = shifts.length > 1;
  const times = rounds.times || {};
  const rows = Object.entries(rounds.days || {})
    .map(([d, e]) => [d, Object.entries(e).filter(([, v]) => !v.open && v.missing.length)])
    .filter(([, bad]) => bad.length)
    .sort(([a], [b]) => (a < b ? 1 : -1));
  if (!rounds.judged) return null;
  const shown = all ? rows : rows.slice(0, SHOWN_DAYS);

  const parts = (s, v) => {
    if (v.missing.length === v.owed.length) return [{ key: "all", kind: "miss", text: T.rNothing }];
    const out = [];
    [1, 2, 3].forEach((r) => {
      const st = roundState(v, r);
      if (!st || !st.miss.length) return;
      out.push({
        key: r, kind: st.kind, time: times[s]?.[r] || fill(T.rRound, { r }),
        text: st.kind === "miss" ? T.rWhole : st.miss.map((c) => tx(section(c))).join(", "),
      });
    });
    return out;
  };

  return (
    <div className="px-4 pb-4 sm:px-5 sm:pb-5">
      <div className="pt-3" style={{ borderTop: "1px solid var(--border)" }}>
        {!rows.length ? (
          <p className="text-sm flex items-center gap-2" style={{ color: "var(--text-2)" }}>
            <CircleCheck aria-hidden size={16} style={{ color: "#22c55e" }} />{T.rAllDone}
          </p>
        ) : (
          <>
            <div className="text-xs font-medium mb-1.5" style={{ color: "var(--text-3)" }}>{T.rMissed}</div>
            <ul>
              {shown.map(([d, bad]) => (
                <li key={d} className="flex gap-3 py-1.5 text-sm" style={{ borderTop: "1px solid var(--border)" }}>
                  <span className="w-11 shrink-0 font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
                    {`${d.slice(8)}.${d.slice(5, 7)}`}
                  </span>
                  <span className="min-w-0 flex flex-col gap-0.5">
                    {bad.map(([s, v]) => (
                      <span key={s} className="min-w-0" style={{ color: "var(--text-2)" }}>
                        {two && <span className="text-xs mr-1.5" style={{ color: "var(--text-3)" }}>{fill(T.shiftN, { n: s })}</span>}
                        {parts(s, v).map((x, k) => (
                          <span key={x.key}>
                            {k > 0 && <span aria-hidden style={{ color: "var(--text-4)" }}> · </span>}
                            <span aria-hidden className="inline-block w-2 h-2 rounded-sm mr-1.5 align-middle"
                              style={{ background: ROUND_FILL[x.kind] }} />
                            {x.time && <b className="font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{x.time} </b>}
                            {x.text}
                          </span>
                        ))}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            {rows.length > SHOWN_DAYS && (
              <Button variant="ghost" size="sm" className="mt-1" onClick={() => setAll((v) => !v)}>
                {all ? T.rLess : fill(T.rMore, { n: rows.length - SHOWN_DAYS })}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// One headline figure: its swatch and label, the number, and one line under it
// that is always there, so nothing below moves when it fills in.
function Figure({ label, swatch, sub, subIcon, children }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--text-3)" }}>
        {swatch}<span className="truncate">{label}</span>
      </div>
      <div className="mt-1 text-[32px] leading-none font-semibold tabular-nums whitespace-nowrap" style={{ color: "var(--text-1)" }}>
        {children}
      </div>
      <p className="mt-1.5 text-xs h-4 flex items-center gap-1.5 min-w-0" style={{ color: "var(--text-3)" }} title={sub || undefined}>
        {subIcon}<span className="truncate">{sub}</span>
      </p>
    </div>
  );
}
