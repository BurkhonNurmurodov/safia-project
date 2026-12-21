import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock3 } from "lucide-react";
import Layout from "../../components/layout/Layout";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import DateRangePicker from "../../components/ui/DateRangePicker";
import Button from "../../components/ui/Button";
import { Meter, RankRow, RankHead } from "../../components/ui/Meter";
import { SectionHead } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useFactoryParams } from "../../context/FactoryContext";
import api from "../../utils/api";
import { dayShort, fill, useMedCheckT } from "../medCheckText";
import { useMedAppT } from "./medAppText";
import { addDays, MedTile, useMedScope } from "./medShared";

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
 * the level below it. Laid out as the canvas design's «Tahlil» (2026-12-21):
 * three tiles, the 26 weeks as equal columns around their average, the
 * ranking as a list.
 */

const NO_PARAMS = {};
const WAVE_H = 180;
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
  // per cell of the period: days at work without a valid check, clinic visits
  // marked and how many of them came after the last day to go
  const per = useMemo(() => {
    const t = { days: 0, went: 0, late: 0 };
    for (const [cid, v] of Object.entries(R?.cells || {})) {
      if (!scope.covers(Number(cid))) continue;
      t.days += v.came_expired || 0;
      t.went += v.went || 0;
      t.late += v.went_late || 0;
    }
    return t;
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
    // the overdue — expired or past the last day to go — must go THIS week:
    // they stand in the first column
    let now = 0;
    for (const r of dated) {
      if (r.visit) continue;
      if (OVERDUE.has(r.state)) { now += 1; col[0].n += 1; continue; }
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
    // The bars set the scale, not the capacity: the capacity is in each
    // column's tooltip and in the yellow of a week above it.
    const max = Math.ceil(Math.max(1, ...col.map((c, i) => Math.max(c.n, out[i] + moved[i]))) * 1.15);
    // the dashed line: the average week; a small scope keeps one decimal, so
    // a line that is drawn is never called «0»
    const avgRaw = col.reduce((a, c) => a + c.n, 0) / col.length;
    const avg = avgRaw >= 10 ? Math.round(avgRaw) : Math.round(avgRaw * 10) / 10;
    return { col, now, over, peak, moved, out, shifted, rest, max, avg, avgRaw };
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
      const x = g.get(k) || { key: k, n: 0, valid: 0, days: 0, cells: new Set() };
      x.n += 1;
      if (r.valid) x.valid += 1;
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
  const sorted = useMemo(() => [...rank].sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101)
    || b.days - a.days || a.name.localeCompare(b.name, undefined, { numeric: true })), [rank]);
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
  const latePct = per.went ? Math.round((per.late / per.went) * 100) : null;

  const waveCard = wave && (() => {
    const px = (v) => (v / wave.max) * WAVE_H;
    const good = !wave.over.length || (smooth && !wave.rest);
    return (
      <section className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead title={T.waveHead} subtitle={fill(T.waveAvg, { n: wave.avg })} size="lg" flush
          right={wave.over.length > 0 && (
            <Button size="lg" variant={smooth ? "secondary" : "primary"} onClick={() => setSmooth((v) => !v)}>
              {smooth ? T.smoothOff : T.smooth}
            </Button>
          )} />
        <div className="px-3 sm:px-6 pb-5 flex flex-col gap-4">
          <div className="relative flex items-end gap-[2px] sm:gap-1" style={{ height: WAVE_H }} role="img"
            aria-label={wave.over.length ? fill(T.waveOver, { n: wave.over.length, week: dayShort(wave.peak.start, TM), m: wave.peak.n }) : T.waveOk}>
            {wave.avgRaw > 0 && (
              <span aria-hidden className="absolute left-0 right-0 border-t border-dashed pointer-events-none"
                style={{ bottom: px(wave.avgRaw), borderColor: "var(--text-4)" }} />
            )}
            {wave.col.map((c, i) => {
              const n = smooth ? wave.out[i] : c.n;
              const early = smooth ? wave.moved[i] : 0;
              const hot = !smooth && c.n > c.cap;
              const tip = fill(T.tipWeek, { a: dayShort(c.start, TM), b: dayShort(c.end, TM), n: n + early, cap: c.cap })
                + (i === 0 && wave.now ? ` · ${T.weekFirst}` : "");
              return (
                <span key={c.start} className="flex-1 min-w-0 h-full flex flex-col justify-end gap-px" title={tip}>
                  {early > 0 && <span className="rounded-t-[3px]" style={{ height: px(early), background: "#C8973F" }} />}
                  <span className={early ? "" : "rounded-t-[3px]"}
                    style={{ height: n ? px(n) : 2, minHeight: n ? 2 : 0, background: !n ? "var(--border)" : hot ? "#eab308" : "#475569" }} />
                </span>
              );
            })}
          </div>
          <div aria-hidden className="flex gap-[2px] sm:gap-1 -mt-2 text-[11px]" style={{ color: "var(--text-3)" }}>
            {wave.col.map((c, i) => (
              <span key={c.start} className="flex-1 min-w-0 whitespace-nowrap overflow-visible">{i % 4 === 0 ? dayShort(c.start, TM) : ""}</span>
            ))}
          </div>
          <div className="flex items-center gap-3.5 rounded-xl px-4 py-3.5"
            style={{ background: "var(--bg-inner)", border: `1px solid ${good ? "var(--border)" : smooth ? "rgba(200,151,63,0.4)" : "rgba(234,179,8,0.35)"}` }}>
            <span aria-hidden className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0"
              style={{ background: good ? "#22c55e" : smooth ? "#C8973F" : "#eab308" }} />
            <span className="text-sm leading-relaxed min-w-0" style={{ color: "var(--text-1)" }}>
              {!wave.over.length ? T.waveOk
                : !smooth ? fill(T.waveOver, { n: wave.over.length, week: dayShort(wave.peak.start, TM), m: wave.peak.n })
                  : (
                    <>
                      {wave.rest ? fill(T.smoothRest, { n: wave.shifted, k: wave.rest }) : fill(T.smoothDone, { n: wave.shifted })}
                      {" "}<span style={{ color: "var(--text-3)" }}>{T.smoothCost}</span>
                    </>
                  )}
            </span>
          </div>
        </div>
      </section>
    );
  })();

  const rankCard = level && (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <RankHead title={rankTitle} bar={T.colValid} tail={T.colDays} />
      {sorted.length ? (
        <ul>
          {sorted.map((x) => {
            const can = !(level === "leader" && x.key === "none");
            return (
              <RankRow key={x.key} label={x.name}
                note={level === "cell" ? fill(T.draftWho, { n: x.n }) : fill(T.cellsN, { n: x.cells.size })}
                value={x.pct} valueText={x.pct == null ? "—" : `${x.pct} %`} color={bandInk(x.pct)}
                tail={<span style={{ color: x.days ? "var(--status-bad)" : "var(--text-3)" }}>{x.days}</span>}
                onClick={can ? () => drill(x) : undefined} title={can ? fill(T.drill, { name: x.name }) : undefined} />
            );
          })}
        </ul>
      ) : (
        <p className="px-5 py-6 text-sm text-center" style={{ color: "var(--text-3)", borderTop: "1px solid var(--border)" }}>{T.rankEmpty}</p>
      )}
    </section>
  );

  return (
    <Layout title={TM.title} subtitle={T.tTrend}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker month dateFrom={`${ym}-01`} dateTo={`${ym}-28`}
            setDateFrom={(iso) => setYm(String(iso).slice(0, 7))} setDateTo={() => {}}
            max={today || undefined} triggerClassName="px-3 py-2 text-sm" />
          <FilterPanel sections={scope.sections} />
        </div>
        {body ?? (
          <>
            <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
              <MedTile label={T.validTitle} value={validPct ?? "—"} unit={validPct != null ? "%" : undefined}
                sub={<>{fill(T.validOf, { n: dated.length, v: validN })}{noDateN ? ` · ${fill(T.nodateNote, { n: noDateN })}` : ""}</>}>
                <Meter value={validPct} color={bandInk(validPct)} label={`${validPct ?? 0}%`} />
              </MedTile>
              <MedTile label={T.daysTitle} value={per.days} unit={T.daysUnit}
                ink={per.days ? "var(--status-bad)" : undefined}
                sub={sinceNote ? `${T.daysSub} · ${sinceNote}` : T.daysSub} />
              <MedTile label={T.lateTitle} value={per.late} unit={T.unitPeople}
                ink={per.late ? "var(--status-warn)" : undefined}
                sub={latePct != null ? fill(T.lateSub, { p: latePct }) : T.lateNone} />
            </div>
            {waveCard}
            {rankCard}
          </>
        )}
      </div>
    </Layout>
  );
}
