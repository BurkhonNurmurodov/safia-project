import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock3, Waves, Trophy } from "lucide-react";
import Layout from "../../components/layout/Layout";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import DateRangePicker from "../../components/ui/DateRangePicker";
import Button from "../../components/ui/Button";
import KPICard from "../../components/ui/KPICard";
import { Meter } from "../../components/ui/Meter";
import TableCard, { Th, EmptyRow, nextSort, SectionHead } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useFactoryParams } from "../../context/FactoryContext";
import api from "../../utils/api";
import { dayShort, fill, useMedCheckT } from "../medCheckText";
import { useMedAppT } from "./medAppText";
import { addDays, useMedScope } from "./medShared";

/**
 * «Tibbiy ko'rik · Tahlil» (services/med_plan.py `trend`, docs/med-check.md
 * «The app»).
 *
 * Insight: checks are valid for six months, so whoever went together expires
 * together — the work comes in waves, and a wave the clinic cannot take turns
 * into people at the line without a check. Concept: the next 26 weeks as
 * bars of who must go, the clinic's capacity on each, and one button that
 * shows what sending the overflow a few weeks earlier would do. Below, who
 * keeps their people valid — one level under the current pick, a row opening
 * the level below it.
 */

const NO_PARAMS = {};
const WAVE_H = 176;
const SHIFT_BACK = 8;
const VALID_TARGET = 95;
// Expired or past the last day to go, and not at the clinic yet («Klinikaga
// bordi» rows wait for their result and are counted by nothing here).
const OVERDUE = new Set(["expired", "late"]);
const bandInk = (p) => (p == null ? "#94a3b8" : p < 85 ? "#ef4444" : p < VALID_TARGET ? "#eab308" : "#22c55e");
const monthEnd = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export default function MedTrend() {
  const TM = useMedCheckT();
  const T = useMedAppT();
  const query = useFactoryParams(NO_PARAMS);
  const [ym, setYm] = useState(() => new Date().toISOString().slice(0, 7));
  const [smooth, setSmooth] = useState(false);
  const [sort, setSort] = useState(null);
  const board = useQuery({
    queryKey: ["med-check-board", query],
    queryFn: () => api.get("/api/med-check/board", { params: query }).then((r) => r.data),
    placeholderData: (prev) => prev,
    refetchInterval: 10 * 60 * 1000,
  });
  const trend = useQuery({
    queryKey: ["med-check-trend", ym, query],
    queryFn: () => api.get("/api/med-check/trend", { params: { from: `${ym}-01`, to: monthEnd(ym), ...query } }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });
  const B = board.data;
  const R = trend.data;
  const cells = B?.cells || {};
  const scope = useMedScope(cells, B?.units || {});
  const today = B?.today;
  const rows = useMemo(() => (B?.rows || []).filter((r) => scope.covers(r.cell)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [B, scope.shift, scope.unit, scope.lead, scope.cell]);
  const dated = useMemo(() => rows.filter((r) => r.next), [rows]);
  const S = R?.settings;

  // ── the three tiles ──
  const validN = dated.filter((r) => r.valid).length;
  const validPct = dated.length ? Math.round((validN / dated.length) * 100) : null;
  const overdue = dated.filter((r) => OVERDUE.has(r.state)).length;
  const keptDays = useMemo(() => {
    let n = 0;
    for (const [cid, v] of Object.entries(R?.cells || {})) if (scope.covers(Number(cid))) n += v.came_expired || 0;
    return n;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [R, cells, scope.shift, scope.unit, scope.lead, scope.cell]);

  // ── the wave: dated workers by the week their last day to go falls in;
  //    the capacity the picks can use — the clinic's per plant, never more
  //    than the cells' own limit allows ──
  const wave = useMemo(() => {
    const weeks = R?.weeks || [];
    if (!weeks.length || !today) return null;
    const scopeCells = new Set(rows.map((r) => r.cell));
    const plants = new Set([...scopeCells].map((c) => cells[c]?.factory_id).filter((x) => x != null));
    const capOf = (fid) => {
      const v = S?.per_day?.[String(fid)];
      return Number.isInteger(v) ? v : (S?.default_per_day ?? 12);
    };
    const perDay = Math.min([...plants].reduce((s, f) => s + capOf(f), 0) || (S?.default_per_day ?? 12),
      (S?.per_cell ?? 2) * Math.max(1, scopeCells.size));
    const col = weeks.map((w) => ({ start: w.start, end: addDays(w.start, 6), n: 0, cap: perDay * w.open, moved: 0 }));
    let now = 0;
    for (const r of dated) {
      if (r.visit) continue;
      if (OVERDUE.has(r.state)) { now += 1; continue; }
      if (!r.go || r.go < today) continue;
      const i = col.findIndex((c) => r.go >= c.start && r.go <= c.end);
      if (i >= 0) col[i].n += 1;
    }
    const over = col.filter((c) => c.n > c.cap);
    let peak = null;
    for (const c of col) if (!peak || c.n - c.cap > peak.n - peak.cap) peak = c;
    // «To'lqinni tekislash»: each week's excess goes to the nearest earlier
    // weeks with room, up to eight weeks back.
    const moved = col.map(() => 0);
    const out = col.map((c) => c.n);
    let shifted = 0;
    let rest = 0;
    for (let i = 0; i < col.length; i += 1) {
      let extra = out[i] - col[i].cap;
      if (extra <= 0) continue;
      for (let j = i - 1; j >= Math.max(0, i - SHIFT_BACK) && extra > 0; j -= 1) {
        const room = col[j].cap - out[j] - moved[j];
        if (room <= 0) continue;
        const k = Math.min(room, extra);
        moved[j] += k;
        out[i] -= k;
        extra -= k;
        shifted += k;
      }
      rest += Math.max(0, extra);
    }
    // The bars set the scale, not the capacity: a capacity far above the
    // demand is simply not drawn — it says there is room.
    const max = Math.ceil(Math.max(1, now, ...col.map((c, i) => Math.max(c.n, out[i] + moved[i]))) * 1.25);
    return { col, now, over, peak, moved, out, shifted, rest, max };
  }, [R, today, rows, dated, cells, S]);

  // ── the ranking: one level below the deepest pick ──
  const level = scope.level;
  const rank = useMemo(() => {
    if (!level) return [];
    const keyOf = (cid) => {
      const c = cells[cid];
      if (!c) return null;
      return level === "unit" ? c.unit : level === "leader" ? (c.leader_id ?? "none") : c.id;
    };
    const g = new Map();
    for (const r of dated) {
      const k = keyOf(r.cell);
      if (k == null) continue;
      const x = g.get(k) || { key: k, n: 0, valid: 0, overdue: 0, days: 0, cells: new Set() };
      x.n += 1;
      if (r.valid) x.valid += 1;
      if (OVERDUE.has(r.state)) x.overdue += 1;
      x.cells.add(r.cell);
      g.set(k, x);
    }
    for (const [cid, v] of Object.entries(R?.cells || {})) {
      const k = keyOf(Number(cid));
      if (k != null && g.has(k) && scope.covers(Number(cid))) g.get(k).days += v.came_expired || 0;
    }
    const nameOf = (k) => (level === "unit" ? scope.unitName(k)
      : level === "leader" ? (k === "none" ? T.noLeader : scope.leadName(k)) : String(cells[k]?.code ?? ""));
    return [...g.values()].map((x) => ({ ...x, name: nameOf(x.key), pct: x.n ? Math.round((x.valid / x.n) * 100) : null }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, dated, R, cells, T]);
  const sorted = useMemo(() => {
    const byWorst = (a, b) => (a.pct ?? 101) - (b.pct ?? 101) || b.overdue - a.overdue || a.name.localeCompare(b.name);
    if (!sort) return [...rank].sort(byWorst);
    const m = sort.dir === "asc" ? 1 : -1;
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
      valid: (a, b) => (a.pct ?? -1) - (b.pct ?? -1),
      overdue: (a, b) => a.overdue - b.overdue,
      days: (a, b) => a.days - b.days,
    }[sort.key];
    return [...rank].sort((a, b) => m * cmp(a, b) || byWorst(a, b));
  }, [rank, sort]);
  const drill = (x) => {
    if (level === "unit") scope.setUnit(x.key);
    else if (level === "leader" && x.key !== "none") scope.setLead(x.key);
    else if (level === "cell") scope.setCell(x.key);
  };
  const rankTitle = level === "unit" ? T.rankUnit : level === "leader" ? T.rankLeader : T.rankCell;

  // ── the page ──
  let body = null;
  if (board.isLoading || trend.isLoading) {
    body = (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-[120px] rounded-xl" />)}
        </div>
        <SkeletonBlock className="h-72 rounded-2xl" />
        <SkeletonBlock className="h-64 rounded-2xl" />
      </div>
    );
  } else if (board.isError || trend.isError) {
    body = <EmptyState tone="danger" title={TM.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => { board.refetch(); trend.refetch(); }}>{TM.retry}</Button>} />;
  } else if (!B.ready) {
    body = <EmptyState icon={Clock3} title={TM.notReady} message={TM.notReadyMsg} showUploadLink={false} height="h-72" />;
  }

  const sinceNote = R?.since && R.since > R.from ? fill(T.daysSince, { since: dayShort(R.since, TM) }) : null;
  const noDateN = rows.length - dated.length;
  const onSort = (k) => setSort((s) => nextSort(s, k));
  const tick = (c, i) => {
    const d = new Date(`${c.start}T00:00:00Z`);
    const first = i === 0 || d.getUTCDate() <= 7;
    return first ? TM.mon[d.getUTCMonth()] : "";
  };

  const waveCard = wave && (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={Waves} title={T.waveTitle} subtitle={T.waveSub} size="lg"
        right={wave.over.length > 0 && (
          <Button size="lg" variant={smooth ? "secondary" : "primary"} onClick={() => setSmooth((s) => !s)}>
            {smooth ? T.smoothOff : T.smooth}
          </Button>
        )} />
      <div className="px-3 sm:px-6 pt-5 pb-4 overflow-x-auto">
        <div className="min-w-[560px]">
          <div className="flex items-end gap-[3px]" style={{ height: WAVE_H }} role="img"
            aria-label={wave.over.length ? fill(T.waveOver, { n: wave.over.length, week: dayShort(wave.peak.start, TM), m: wave.peak.n }) : T.waveOk}>
            <div className="flex flex-col justify-end items-center w-9 flex-shrink-0 mr-2 h-full" title={fill(T.tipNow, { n: wave.now })}>
              <span className="text-[11px] tabular-nums mb-1 font-semibold" style={{ color: wave.now ? "var(--status-bad)" : "var(--text-4)" }}>{wave.now}</span>
              <div className="w-full rounded-t-md" style={{ height: `${(wave.now / wave.max) * (WAVE_H - 20)}px`, background: "#ef4444", minHeight: wave.now ? 3 : 0 }} />
            </div>
            {wave.col.map((c, i) => {
              const n = smooth ? wave.out[i] : c.n;
              const early = smooth ? wave.moved[i] : 0;
              const hot = !smooth && c.n > c.cap;
              const px = (v) => (v / wave.max) * (WAVE_H - 20);
              return (
                <div key={c.start} className="relative flex-1 min-w-0 h-full flex flex-col justify-end"
                  title={fill(T.tipWeek, { a: dayShort(c.start, TM), b: dayShort(c.end, TM), n: n + early, cap: c.cap })}>
                  {c.cap > 0 && c.cap <= wave.max && (
                    <span aria-hidden className="absolute left-0 right-0 border-t border-dashed"
                      style={{ bottom: px(c.cap), borderColor: "var(--text-3)", opacity: 0.55 }} />
                  )}
                  {early > 0 && <div className="w-full rounded-t-sm" style={{ height: px(early), background: "#C8973F" }} />}
                  <div className={`w-full ${early ? "" : "rounded-t-sm"}`}
                    style={{ height: px(n), minHeight: n ? 2 : 0, background: hot ? "#eab308" : "#64748b" }} />
                </div>
              );
            })}
          </div>
          <div className="flex gap-[3px] mt-1.5 text-[11px]" style={{ color: "var(--text-3)" }}>
            <span className="w-9 flex-shrink-0 mr-2 text-center truncate">{T.waveNow}</span>
            {wave.col.map((c, i) => <span key={c.start} className="flex-1 min-w-0 whitespace-nowrap overflow-visible">{tick(c, i)}</span>)}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 sm:px-6 pb-3 text-[11px]" style={{ color: "var(--text-3)" }}>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "#ef4444" }} />{T.waveNow}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 border-t border-dashed" style={{ borderColor: "var(--text-3)" }} />{T.waveCap}</span>
        {smooth && <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "#C8973F" }} />{T.waveMoved}</span>}
      </div>
      <div className="mx-4 sm:mx-6 mb-5 flex items-start gap-3 rounded-xl px-4 py-3 text-sm"
        style={{ background: "var(--bg-inner)", border: `1px solid ${wave.over.length && !(smooth && !wave.rest) ? "rgba(234,179,8,0.45)" : "var(--border)"}` }}>
        <span aria-hidden className="w-2.5 h-2.5 rounded-[3px] mt-1.5 flex-shrink-0"
          style={{ background: !wave.over.length || (smooth && !wave.rest) ? "#22c55e" : "#eab308" }} />
        <span className="min-w-0" style={{ color: "var(--text-2)" }}>
          {!wave.over.length ? T.waveOk
            : !smooth ? fill(T.waveOver, { n: wave.over.length, week: dayShort(wave.peak.start, TM), m: wave.peak.n })
              : (
                <>
                  {wave.rest ? fill(T.smoothRest, { n: wave.shifted, k: wave.rest }) : fill(T.smoothDone, { n: wave.shifted })}
                  <span className="block text-xs mt-1" style={{ color: "var(--text-3)" }}>{T.smoothCost}</span>
                </>
              )}
        </span>
      </div>
    </section>
  );

  return (
    <Layout title={TM.title} subtitle={T.tTrend}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker month dateFrom={`${ym}-01`} dateTo={`${ym}-28`}
            setDateFrom={(iso) => setYm(String(iso).slice(0, 7))} setDateTo={() => {}}
            max={today || undefined} triggerClassName="px-3 py-2 text-sm" />
          <FilterPanel sections={scope.sections} />
        </div>
        {body ?? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <KPICard size="lg" label={T.validTitle} value={validPct ?? "—"} unit={validPct != null ? "%" : undefined}
                valueColor={validPct != null ? bandInk(validPct) : undefined}
                sub={<>{fill(T.validSub, { v: validN, n: dated.length })}{noDateN ? ` · ${fill(T.nodateNote, { n: noDateN })}` : ""}</>}>
                <Meter value={validPct} target={VALID_TARGET} color={bandInk(validPct)} label={`${validPct ?? 0}%`} />
              </KPICard>
              <KPICard label={T.overdueTitle} value={overdue} unit={T.people} sub={T.overdueSub}
                valueColor={overdue ? "var(--status-bad)" : undefined} />
              <KPICard label={T.daysTitle} value={keptDays} unit={T.daysUnit} sub={sinceNote || undefined}
                valueColor={keptDays ? "var(--status-bad)" : undefined} />
            </div>
            {waveCard}
            {level && (
              <TableCard icon={Trophy} title={rankTitle} right={<span className="tabular-nums">{sorted.length}</span>}>
                <thead>
                  <tr>
                    <Th label={T.colName} k="name" sort={sort} onSort={onSort} />
                    <Th label={T.colValid} k="valid" sort={sort} onSort={onSort} cls="w-[40%]" />
                    <Th label={T.colOverdue} k="overdue" sort={sort} onSort={onSort} cls="text-right" />
                    <Th label={T.colDays} k="days" sort={sort} onSort={onSort} cls="text-right" />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((x) => {
                    const can = !(level === "leader" && x.key === "none");
                    return (
                      <tr key={x.key} onClick={can ? () => drill(x) : undefined}
                        className={can ? "cursor-pointer" : ""} title={can ? fill(T.drill, { name: x.name }) : undefined}>
                        <td className="px-3 py-2 font-medium max-w-[240px] truncate">
                          {can ? (
                            <button type="button" className="truncate max-w-full text-left" onClick={(e) => { e.stopPropagation(); drill(x); }}>
                              {x.name}
                            </button>
                          ) : x.name}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-3">
                            <div className="flex-1 min-w-[80px]"><Meter value={x.pct} color={bandInk(x.pct)} height={5} label={`${x.pct}%`} /></div>
                            <span className="w-11 text-right tabular-nums font-semibold" style={{ color: bandInk(x.pct) }}>{x.pct == null ? "—" : `${x.pct}%`}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums" style={{ color: x.overdue ? "var(--status-bad)" : "var(--text-3)" }}>{x.overdue}</td>
                        <td className="px-3 py-2 text-right tabular-nums" style={{ color: x.days ? "var(--text-1)" : "var(--text-3)" }}>{x.days}</td>
                      </tr>
                    );
                  })}
                  {!sorted.length && <EmptyRow colSpan={4}><span className="text-sm" style={{ color: "var(--text-3)" }}>{T.rankEmpty}</span></EmptyRow>}
                </tbody>
              </TableCard>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
