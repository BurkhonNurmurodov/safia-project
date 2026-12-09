// «Uskunalar tozaligi» · «Tahlil» — how the rounds of a period ended
// (2026-12-09; backend `equipment_clean_rounds.analysis`, the roll
// `equipment_rounds`). A round PASSES when its first sending was clean and on
// time; dirty, unclear, late and missed fail it; a round the AI could not read
// is counted nowhere.
//
// Insight: a manager needs to see WHO keeps their machines clean on time and
// whose machines keep coming back — and what the AI keeps finding there — to
// know whom to talk to. Concept: the people first, like the leaders' board —
// the period's score drawn as how its rounds ended, the score by day, the
// podium and the ranking, every person's days as a grid, then what the AI
// found. A responsible person alone reads their own score and their place.
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import ReactApexChart from "react-apexcharts";
import { AlertTriangle, Clock3, Crown, ShieldCheck, Trophy, UserRound } from "lucide-react";
import KPICard from "../../components/ui/KPICard";
import { Meter, RankRow, SplitBar, SplitLegend } from "../../components/ui/Meter";
import TableCard, { Th, SectionHead } from "../../components/ui/DataTable";
import DateRangePicker from "../../components/ui/DateRangePicker";
import EmptyState from "../../components/ui/EmptyState";
import Button from "../../components/ui/Button";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { useFactorySection } from "../../components/ui/FactorySelect";
import { useFactoryParams } from "../../context/FactoryContext";
import { PersonLink } from "../../components/people/peopleUtil";
import { useLang } from "../../context/LangContext";
import { useTheme } from "../../context/ThemeContext";
import { useTranslit } from "../../utils/transliterate";
import { useChartTheme } from "../../hooks/useChartTheme";
import useElementWidth from "../../hooks/useElementWidth";
import useIsMobile from "../../hooks/useIsMobile";
import { axisLabelPx, listChartDays, padChartFrom, ticksForWidth } from "../../utils/chartRange";
import { bucketTick, trendGrain } from "../../utils/trendBuckets";
import { vypTone } from "../../utils/statusBands";
import { medalOf, hexA } from "../../components/kpi/kpiUtil";
import api from "../../utils/api";
import { fill } from "./ecText";

// the day scoring starts (`equipment_clean_rounds.SCORE_FROM`)
const SCORE_FROM = "2026-12-08";
const NONE = "none";
// how a round ended — one hue each, the board's state hues where they share a meaning
const RESULT = [
  { key: "pass", color: "#22c55e" },
  { key: "late", color: "#f97316" },
  { key: "unclear", color: "#eab308" },
  { key: "dirty", color: "#ef4444" },
  { key: "missed", color: "#94a3b8" },
];
// the three lines of the trend — series, not states
const LINES = [
  { key: "pass_pct", color: "#22c55e" },
  { key: "clean_pct", color: "#3b82f6" },
  { key: "on_time_pct", color: "#a855f7" },
];
const INK = { ok: "var(--status-ok)", warn: "var(--status-warn)", bad: "var(--status-bad)" };
const FILL = { ok: "#22c55e", warn: "#eab308", bad: "#ef4444" };
const pct = (v) => (v == null ? "—" : `${v}%`);
const inkOf = (v) => INK[vypTone(v)] || "var(--text-1)";
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ddmm = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;

function startOf(today) {
  const d = new Date(`${today}T00:00:00`);
  d.setDate(d.getDate() - 29);
  const from = iso(d);
  return from < SCORE_FROM ? SCORE_FROM : from;
}

export default function Analysis({ T, lead, board, today }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const A = T.an;
  const [from, setFrom] = useState(() => startOf(today));
  const [to, setTo] = useState(today);
  const [shiftSel, setShift] = useState("");
  const [unitSel, setUnit] = useState("");
  const [personSel, setPerson] = useState("");
  const factorySection = useFactorySection();
  const base = useMemo(() => ({
    date_from: from, date_to: to,
    ...(shiftSel ? { shift: shiftSel } : {}),
    ...(unitSel ? { unit: unitSel } : {}),
    ...(personSel ? { person: personSel } : {}),
  }), [from, to, shiftSel, unitSel, personSel]);
  const params = useFactoryParams(base);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["equipment-clean-analysis", params],
    queryFn: () => api.get("/api/equipment-clean/analysis", { params }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const me = data?.scope === "me";

  // The brigadir and person lists are read off today's board (who answers for
  // what now) and the period's own people (who answered then).
  const unitOpts = useMemo(() => {
    const seen = new Map();
    for (const i of board?.items || []) seen.set(i.unit == null ? NONE : String(i.unit), i.unit == null ? T.noUnit : tl(i.brigadir || "") || T.noUnit);
    return [...seen].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [board, tl, T]);
  const personOpts = useMemo(() => {
    const seen = new Map();
    for (const i of board?.items || []) {
      if (i.person && (!unitSel || (i.unit == null ? NONE : String(i.unit)) === unitSel)) seen.set(String(i.person.vid), tl(i.person.name));
    }
    for (const p of data?.people || []) seen.set(String(p.vid), tl(p.name));
    if (personSel && !seen.has(personSel)) seen.set(personSel, personSel);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
  }, [board, data, unitSel, personSel, tl]);

  const shiftSection = {
    key: "shift", icon: Clock3, label: T.fShift, pinned: true,
    active: shiftSel !== "", display: shiftSel ? fill(T.shiftN, { s: shiftSel }) : "",
    onClear: () => setShift(""),
    render: ({ close } = {}) => (
      <PickFilter close={close} value={shiftSel} onChange={setShift}
        opts={[{ value: "", label: t("filter.all") }, { value: "1", label: fill(T.shiftN, { s: 1 }) }, { value: "2", label: fill(T.shiftN, { s: 2 }) }]} />
    ),
  };
  const sections = me ? [shiftSection] : [
    ...(factorySection ? [factorySection] : []),
    shiftSection,
    {
      key: "unit", icon: ShieldCheck, label: T.fUnit, pinned: true,
      active: unitSel !== "", display: unitOpts.find((o) => o.value === unitSel)?.label || "",
      onClear: () => { setUnit(""); setPerson(""); },
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={unitSel} onChange={(v) => { setUnit(v); setPerson(""); }}
          opts={[{ value: "", label: t("filter.all") }, ...unitOpts]} />
      ),
    },
    {
      key: "person", icon: UserRound, label: T.fPerson,
      active: personSel !== "", display: personOpts.find((o) => o.value === personSel)?.label || "",
      onClear: () => setPerson(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={personSel} onChange={setPerson}
          opts={[{ value: "", label: t("filter.all") }, ...personOpts]} />
      ),
    },
  ];

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      {lead}
      <DateRangePicker compactLabel dateFrom={from} dateTo={to} min={SCORE_FROM} max={today}
        setDateFrom={(v) => setFrom(v && v < SCORE_FROM ? SCORE_FROM : v)} setDateTo={setTo} />
      <FilterPanel sections={sections} />
    </div>
  );

  if (isPending) {
    return (
      <div className="space-y-4" aria-hidden>
        {toolbar}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SkeletonBlock className="col-span-2 h-[148px] rounded-xl" />
          <SkeletonBlock className="h-[148px] rounded-xl" />
          <SkeletonBlock className="h-[148px] rounded-xl" />
        </div>
        <SkeletonBlock className="h-[320px] w-full rounded-2xl" />
      </div>
    );
  }
  if (isError && !data) {
    return (
      <div className="space-y-4">
        {toolbar}
        <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <EmptyState tone="danger" icon={AlertTriangle} title={T.loadFail} message="" showUploadLink={false} height="h-56"
            action={<Button variant="secondary" onClick={() => refetch()}>{T.retry}</Button>} />
        </div>
      </div>
    );
  }

  const tot = data.totals;
  if (!tot.decided) {
    return (
      <div className="space-y-4">
        {toolbar}
        <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <EmptyState icon={Trophy} title={A.empty} message="" showUploadLink={false} height="h-64" />
        </div>
      </div>
    );
  }

  const parts = RESULT.map((r) => ({ key: r.key, label: A.res[r.key], value: tot.results?.[r.key] || 0, color: r.color }));
  const place = me && data.me;
  return (
    <div className="space-y-4">
      {toolbar}

      <div className={`grid grid-cols-2 gap-3 ${place ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <KPICard className="col-span-2" size="lg" label={A.rate}
          value={pct(tot.pass_pct)} unit={fill(A.rateOf, { p: tot.pass, n: tot.decided })}
          valueColor={inkOf(tot.pass_pct)}>
          <SplitBar parts={parts} height={8} />
          <SplitLegend className="mt-2.5" parts={parts.filter((p) => p.value > 0)} />
        </KPICard>
        {place && (
          <KPICard label={A.myPlace} value={place.place} unit={fill(A.placeOf, { of: place.of })}
            valueColor={place.place <= 3 ? "var(--brand-text)" : "var(--text-1)"} />
        )}
        <KPICard label={A.clean} value={pct(tot.clean_pct)} sub={`${tot.clean} / ${tot.tried}`}>
          <Meter value={tot.clean_pct} color={LINES[1].color} label={A.clean} />
        </KPICard>
        <KPICard label={A.onTime} value={pct(tot.on_time_pct)} sub={tot.timed ? `${tot.on_time} / ${tot.timed}` : undefined}>
          <Meter value={tot.on_time_pct} color={LINES[2].color} label={A.onTime} />
        </KPICard>
      </div>

      <Trend days={data.days} from={from} to={to} A={A} />

      {!me && data.people.length > 0 && <Ranking people={data.people} A={A} />}
      {!me && data.people.length > 1 && <DayGrid people={data.people} days={data.days} A={A} />}

      <Findings data={data} T={T} A={A} />
    </div>
  );
}

// ── the score by day (by week / month on a long period) ─────────────────────
const mondayOf = (s) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};
const rate = (a, b) => (b ? Math.round((a * 100) / b) : null);

function Trend({ days, from, to, A }) {
  const th = useChartTheme();
  const [ref, width] = useElementWidth();
  const points = useMemo(() => {
    const by = new Map(days.map((d) => [d.day, d]));
    const list = listChartDays(padChartFrom(from, to), to);
    const grain = trendGrain(list.length);
    const out = [];
    let cur = null;
    for (const day of list) {
      const key = grain === "day" ? day : grain === "week" ? mondayOf(day) : day.slice(0, 7);
      if (!cur || cur.key !== key) {
        cur = { key, day, n: [0, 0, 0, 0, 0, 0] };
        out.push(cur);
      }
      const d = by.get(day);
      if (d) {
        cur.n[0] += d.pass; cur.n[1] += d.decided;
        cur.n[2] += d.clean; cur.n[3] += d.tried;
        cur.n[4] += d.on_time; cur.n[5] += d.timed;
      }
    }
    return { grain, list: out };
  }, [days, from, to]);
  const labels = points.list.map((p) => bucketTick(p.day, points.grain));
  const series = [
    { name: A.rate, data: points.list.map((p) => rate(p.n[0], p.n[1])) },
    { name: A.clean, data: points.list.map((p) => rate(p.n[2], p.n[3])) },
    { name: A.onTime, data: points.list.map((p) => rate(p.n[4], p.n[5])) },
  ];
  const options = {
    chart: { type: "line", background: "transparent", toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: false }, fontFamily: "inherit" },
    theme: th.chartTheme,
    colors: LINES.map((l) => l.color),
    stroke: { width: [3, 2, 2], curve: "straight" },
    markers: { size: points.list.length > 31 ? 0 : 3, strokeWidth: 0, hover: { size: 5 } },
    dataLabels: { enabled: false },
    grid: { borderColor: th.gridColor, strokeDashArray: 3, padding: { left: 6, right: 10 } },
    legend: { labels: { colors: th.legendColor }, fontSize: "11px", position: "top", horizontalAlign: "left", markers: { size: 5 } },
    xaxis: {
      categories: labels,
      tickAmount: ticksForWidth(width, labels.length, axisLabelPx(labels)),
      labels: { style: { colors: th.labelColor, fontSize: "10px" }, rotate: 0, hideOverlappingLabels: true },
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false },
    },
    yaxis: { min: 0, max: 100, tickAmount: 4, labels: { style: { colors: th.labelColor, fontSize: "10px" }, formatter: (v) => `${Math.round(v)}%` } },
    tooltip: { theme: th.tooltipTheme, shared: true, intersect: false, y: { formatter: (v) => (v == null ? "—" : `${v}%`) } },
  };
  return (
    <section className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead title={A.trend} />
      <div ref={ref} className="px-2 pb-2" style={{ minHeight: 268 }}>
        <ReactApexChart type="line" height={260} options={options} series={series} />
      </div>
    </section>
  );
}

// ── the podium and the ranking ──────────────────────────────────────────────
function Ranking({ people, A }) {
  const { tl } = useTranslit();
  const { theme } = useTheme();
  const phone = useIsMobile(768);
  const top = people.slice(0, 3);
  // the first in the middle, the way a podium stands
  const stand = top.length === 3 ? [top[1], top[0], top[2]] : top;

  const nameCell = (p, link = true) => {
    const shown = tl(p.name);
    return (
      <span className="flex items-center gap-2 min-w-0">
        <ProfileAvatar name={shown} colorKey={p.name} profileKey={p.keys?.[0]} size={24} className="flex-shrink-0" />
        {link ? <PersonLink employeeId={p.vid} className="truncate min-w-0" title={shown}>{shown}</PersonLink>
          : <span className="truncate min-w-0">{shown}</span>}
      </span>
    );
  };
  const rateCell = (p) => (
    <span className="flex items-center gap-2.5">
      <span className="flex-1 min-w-0"><Meter value={p.pass_pct} color={FILL[vypTone(p.pass_pct)] || "#94a3b8"} label={pct(p.pass_pct)} /></span>
      <b className="w-11 text-right text-[13px] tabular-nums" style={{ color: inkOf(p.pass_pct) }}>{pct(p.pass_pct)}</b>
    </span>
  );

  const mobile = (
    <ul className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      {people.map((p, i) => (
        <li key={p.vid} className="px-4 py-3" style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
          <div className="flex items-center gap-3">
            <span className="w-6 text-sm font-bold tabular-nums" style={{ color: medalOf(p.place, theme) || "var(--text-3)" }}>{p.place}</span>
            <span className="flex-1 min-w-0 text-sm" style={{ color: "var(--text-1)" }}>{nameCell(p, false)}</span>
            <b className="text-sm tabular-nums" style={{ color: inkOf(p.pass_pct) }}>{pct(p.pass_pct)}</b>
          </div>
          <div className="mt-1.5 pl-9 text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
            {A.col.clean} {pct(p.clean_pct)} · {A.col.onTime} {pct(p.on_time_pct)} · {A.col.rounds} {p.decided}
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="space-y-3">
      {people.length > 1 && (
        <div className={`grid gap-3 items-end ${stand.length === 3 ? "grid-cols-3" : stand.length === 2 ? "grid-cols-2" : "grid-cols-1"} ${phone ? "" : "max-w-3xl mx-auto"}`}>
          {stand.map((p) => <Podium key={p.vid} p={p} first={p === top[0]} theme={theme} phone={phone} A={A} />)}
        </div>
      )}
      <TableCard fixed minWidth={720} mobileUntil="md" mobile={mobile} mobileCards
        title={A.ranking} right={<span className="tabular-nums">{people.length}</span>}>
        <thead>
          <tr>
            <Th label={A.col.place} cls="w-[8%]" align="center" />
            <Th label={A.col.person} cls="w-[34%]" />
            <Th label={A.col.rate} cls="w-[26%]" />
            <Th label={A.col.clean} cls="w-[11%]" align="right" />
            <Th label={A.col.onTime} cls="w-[11%]" align="right" />
            <Th label={A.col.rounds} cls="w-[10%]" align="right" />
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.vid}>
              <td className="px-3 py-2 text-center text-[13px] font-bold tabular-nums" style={{ color: medalOf(p.place, theme) || "var(--text-3)" }}>{p.place}</td>
              <td className="px-3 py-2 text-[13px]">{nameCell(p)}</td>
              <td className="px-3 py-2">{rateCell(p)}</td>
              <td className="px-3 py-2 text-right text-[12px] tabular-nums" style={{ color: "var(--text-2)" }}>{pct(p.clean_pct)}</td>
              <td className="px-3 py-2 text-right text-[12px] tabular-nums" style={{ color: "var(--text-2)" }}>{pct(p.on_time_pct)}</td>
              <td className="px-3 py-2 text-right text-[12px] tabular-nums" style={{ color: "var(--text-2)" }}>{p.decided}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    </section>
  );
}

function Podium({ p, first, theme, phone, A }) {
  const { tl } = useTranslit();
  const medal = medalOf(p.place, theme) || medalOf(3, theme);
  const shown = tl(p.name);
  const size = phone ? (first ? 52 : 44) : (first ? 76 : 62);
  return (
    <div className="relative rounded-2xl overflow-hidden text-center"
      style={{
        background: "var(--bg-card)", border: `1px solid ${hexA(medal, first ? 0.55 : 0.32)}`,
        boxShadow: first ? `0 22px 48px -26px ${hexA(medal, 0.6)}` : "none",
      }}>
      <span aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ background: `radial-gradient(130% 75% at 50% -12%, ${hexA(medal, first ? 0.28 : 0.16)} 0%, transparent 70%)` }} />
      <div className="relative flex flex-col items-center" style={{ padding: phone ? (first ? "18px 6px 12px" : "14px 6px 10px") : (first ? "24px 16px 16px" : "18px 14px 14px") }}>
        <span className="absolute font-black leading-none tabular-nums" style={{ top: phone ? 6 : 10, left: phone ? 9 : 14, color: medal, fontSize: phone ? 18 : (first ? 28 : 22) }}>{p.place}</span>
        {!phone && (
          <span aria-hidden className="absolute inline-grid place-items-center rounded-lg"
            style={{ top: 10, right: 12, width: 26, height: 26, color: medal, background: hexA(medal, 0.14) }}>
            {first ? <Crown size={14} /> : <Trophy size={13} />}
          </span>
        )}
        <span className="rounded-full" style={{ padding: 3, background: `linear-gradient(160deg, ${hexA(medal, 1)}, ${hexA(medal, 0.35)})` }}>
          <span className="block rounded-full" style={{ padding: 2, background: "var(--bg-card)" }}>
            <ProfileAvatar name={shown} colorKey={p.name} profileKey={p.keys?.[0]} size={size} />
          </span>
        </span>
        <div className={`mt-2 font-semibold max-w-full ${phone ? "text-[12px] leading-tight min-h-[2.5em] flex items-center justify-center" : "text-[14px] truncate"}`}
          style={{ color: "var(--text-1)" }}><span className={phone ? "line-clamp-2" : undefined}>{shown}</span></div>
        <div className={`mt-1 font-bold tabular-nums ${phone ? "text-lg" : first ? "text-3xl" : "text-2xl"}`} style={{ color: inkOf(p.pass_pct) }}>{pct(p.pass_pct)}</div>
        <div className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{fill(A.rateOf, { p: p.pass, n: p.decided })}</div>
      </div>
    </div>
  );
}

// ── every person's days: one square per day, its colour the day's share of
// rounds passed (the completion band), empty where the person owed none ─────
function DayGrid({ people, days, A }) {
  const { tl } = useTranslit();
  if (days.length > 92) return null;
  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead title={A.grid} />
      <div className="overflow-x-auto pb-3">
        <table className="border-separate" style={{ borderSpacing: 3 }}>
          <thead>
            <tr>
              <th className="sticky left-0 z-[1] min-w-[160px] max-w-[200px]" style={{ background: "var(--bg-card)" }} />
              {days.map((d) => (
                <th key={d.day} className="text-[10px] font-medium tabular-nums px-0" style={{ color: "var(--text-3)" }}>{d.day.slice(8, 10)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.vid}>
                <th scope="row" className="sticky left-0 z-[1] pl-4 pr-3 text-left text-[12px] font-medium truncate min-w-[160px] max-w-[200px]"
                  style={{ background: "var(--bg-card)", color: "var(--text-1)" }} title={tl(p.name)}>{tl(p.name)}</th>
                {days.map((d) => {
                  const c = p.days?.[d.day];
                  const tip = c ? fill(A.dayTip, { d: ddmm(d.day), p: c[0], n: c[1] }) : ddmm(d.day);
                  const hue = c ? FILL[vypTone(rate(c[0], c[1]))] : null;
                  return (
                    <td key={d.day} className="p-0">
                      <span role="img" aria-label={tip} title={tip} className="block w-[22px] h-[22px] rounded-[5px]"
                        style={{ background: hue || "var(--bg-inner)" }} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── what the AI found: the residue, the machines and the cells sent back most ─
function Findings({ data, T, A }) {
  const navigate = useNavigate();
  const { tx } = useTranslit();
  const res = data.findings?.residues || [];
  const lists = [
    {
      key: "residues", title: A.residues, rows: res.slice(0, 6).map((r) => ({
        key: r.residue, label: T.residue[r.residue] || r.residue, n: r.n, text: fill(A.timesN, { n: r.n }),
      })),
    },
    {
      key: "machines", title: A.machines, rows: data.machines.map((m) => ({
        key: m.id, label: [tx(m.name), m.inv && `INV ${m.inv}`].filter(Boolean).join(" · "), n: m.failed,
        text: fill(A.failedOf, { f: m.failed, n: m.decided }),
      })),
    },
    {
      key: "cells", title: A.cells, rows: data.cells.map((c) => ({
        key: c.code, label: c.code, n: c.failed, text: fill(A.failedOf, { f: c.failed, n: c.decided }),
        open: c.id ? () => navigate(`/cells/${c.id}`) : undefined,
      })),
    },
  ].filter((l) => l.rows.length);
  if (!lists.length) return null;
  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead title={A.found} />
      <div>
        {lists.map((l) => {
          const max = Math.max(...l.rows.map((r) => r.n), 1);
          return (
            <div key={l.key} className="min-w-0">
              <div className="px-4 pt-3 pb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{l.title}</div>
              <ul>
                {l.rows.map((r) => (
                  <RankRow key={r.key} label={r.label} title={r.label} value={(r.n * 100) / max}
                    valueText={r.text} color="#ef4444" onClick={r.open} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
