// «Brak hisoboti» → «Tahlil»: money first, the biggest records first.
//
// The month's money sits in a handful of records while the count sits in
// hundreds of small ones, so a total alone says nothing about where to look.
// The view opens on what the period cost, what became of the product, who
// paid and which quantities to check — then the largest records, the causes,
// the days, the cells and products, and brigadir × cause. Every figure hands
// the reader to the register filtered to its rows (`onDrill`).
import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import KPICard from "../ui/KPICard";
import SegmentedToggle from "../ui/SegmentedToggle";
import TableCard, { Th, SectionHead } from "../ui/DataTable";
import CellLink from "../ui/CellLink";
import { SplitBar, SplitLegend, FigureList, RankRow } from "../ui/Meter";
import { FOLD_COLOR } from "../../utils/chartPalette";
import { cellLabel } from "../../utils/cellName";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import BrakTrend from "./BrakTrend";
import {
  useBT, useBrakFmt, fill, compactParts, fmtShare, pctOf, dm, dmy, mlnCell,
  DEC_COLORS, PAID_COLORS, PAID_KEYS, UNUSUAL_HEX, BRAND_HEX,
} from "./brakUtil";

const CAUSES_TOP = 8;
const card = "rounded-2xl overflow-hidden";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };

// ▲ 51% — a rise in defect money is the bad direction.
function Delta({ now, prev }) {
  if (!(prev > 0) || now == null) return null;
  const p = Math.round(((now - prev) / prev) * 100);
  if (p === 0) return <b className="font-semibold" style={{ color: "var(--text-2)" }}>0%</b>;
  return (
    <b className="font-semibold whitespace-nowrap" style={{ color: p > 0 ? "var(--status-bad)" : "var(--status-ok)" }}>
      {p > 0 ? "▲" : "▼"} {Math.abs(p).toLocaleString("ru-RU")}%
    </b>
  );
}

// Thirteen months as bars, the period's own month in full gold — whether this
// month is the high one is read before any number is.
function MonthSpark({ months, label }) {
  const { t } = useLang();
  const F = useBrakFmt();
  const max = Math.max(1, ...months.map((m) => m.cost));
  const tick = (m) => `${m.month.slice(5, 7)}.${m.month.slice(0, 4)}`;
  if (!months.length) return null;
  return (
    <div role="img" aria-label={label}>
      <div className="flex items-end gap-[3px] h-7">
        {months.map((m, i) => (
          <div key={m.month} className="flex-1 rounded-t-[2px]"
            title={`${t(`cal.m${Number(m.month.slice(5, 7)) - 1}`)} ${m.month.slice(0, 4)}: ${F.money(m.cost)}`}
            style={{
              height: `${Math.max(6, (m.cost / max) * 100)}%`,
              background: i === months.length - 1 ? "var(--brand)" : "rgba(var(--brand-rgb), 0.32)",
            }} />
        ))}
      </div>
      <div className="flex justify-between text-[10px] tabular-nums mt-1" style={{ color: "var(--text-3)" }}>
        <span>{tick(months[0])}</span><span>{tick(months[months.length - 1])}</span>
      </div>
    </div>
  );
}

function Hero({ data, onDrill }) {
  const T = useBT();
  const F = useBrakFmt();
  const { tx } = useTranslit();
  const { total, prev_total: prev, unusual } = data;
  const [costN, costU] = compactParts(total.cost, T);

  // (b) what became of the product — the two staff decisions are one segment here
  const dec = useMemo(() => {
    const by = Object.fromEntries((data.decisions || []).map((d) => [d.key, d.cost]));
    const staff = (by.staff_give || 0) + (by.staff_sell || 0);
    const other = (by.other || 0) + (by.none || 0);
    const whole = (data.decisions || []).reduce((a, d) => a + d.cost, 0);
    const parts = [
      ["utilize", by.utilize || 0], ["canteen", by.canteen || 0], ["staff", staff],
      ["approved", by.approved || 0], ["sale", by.sale || 0], ["restore", by.restore || 0], ["other", other],
    // a part under half a percent is a sliver nobody can see: the bar and its legend leave it out
    ].filter(([, v]) => v > 0 && v / (whole || 1) >= 0.005).map(([k, v]) => ({
      key: k, label: T.decShort[k], value: v, color: DEC_COLORS[k], text: fmtShare(v, whole),
    }));
    return { parts, whole, utilize: by.utilize || 0 };
  }, [data.decisions, T]);
  const [utilN, utilU] = compactParts(dec.utilize, T);

  // (c) who bore it
  const paid = useMemo(() => {
    const by = Object.fromEntries((data.paid || []).map((d) => [d.key, d.cost]));
    const whole = (data.paid || []).reduce((a, d) => a + d.cost, 0);
    const parts = PAID_KEYS.map((k) => ({
      key: k, label: T.paidMany[k], value: by[k] || 0, color: PAID_COLORS[k], text: F.short(by[k] || 0),
    })).filter((p) => p.value > 0);
    return { parts, whole, company: by.company || 0 };
  }, [data.paid, T, F]);
  const [compN, compU] = compactParts(paid.company, T);

  const usual = total.cost - unusual.cost;
  const prevUsual = prev.cost - unusual.prev_cost;
  const prevTitle = fill(T.prevTitle, { from: dmy(data.prev.from), to: dmy(data.prev.to) });
  const unit = (u, extra) => [[u, T.som].filter(Boolean).join(" "), extra].filter(Boolean).join(" · ");

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 lg:gap-4">
      <KPICard label={T.kCost} size="lg" value={costN} unit={unit(costU)}
        sub={(
          <span className="block space-y-0.5">
            <span className="block" title={prevTitle}>
              {prev.cost > 0 && <><Delta now={total.cost} prev={prev.cost} /> {T.vsPrev} · </>}
              {fill(T.records, { n: F.int(total.count) })}
            </span>
            {unusual.count > 0 && (
              <span className="block">
                {fill(T.withoutUnusual, { x: F.money(usual) })}
                {prevUsual > 0 && <>, <Delta now={usual} prev={prevUsual} /></>}
              </span>
            )}
            {total.unpriced > 0 && (
              <button type="button" onClick={() => onDrill({ unpriced: true })}
                className="relative z-10 underline underline-offset-2 text-left" style={{ color: "var(--text-2)" }}>
                {fill(T.nUnpriced, { n: F.int(total.unpriced) })}
              </button>
            )}
          </span>
        )}>
        <MonthSpark months={data.months || []} label={T.sparkFrom} />
      </KPICard>

      <KPICard label={T.kUtil} value={utilN} unit={unit(utilU, dec.whole > 0 ? fmtShare(dec.utilize, dec.whole) : null)}>
        <SplitBar parts={dec.parts} height={8} />
        <SplitLegend parts={dec.parts} className="mt-2" />
      </KPICard>

      <KPICard label={T.kCompany} value={compN} unit={unit(compU, paid.whole > 0 ? fmtShare(paid.company, paid.whole) : null)}>
        <SplitBar parts={paid.parts} height={8} />
        <SplitLegend parts={paid.parts} className="mt-2" />
      </KPICard>

      <KPICard label={T.kCheck} icon={AlertTriangle} color={UNUSUAL_HEX} valueColor="var(--text-1)"
        value={F.int(unusual.count)}
        unit={unusual.count > 0 ? `${T.recordsWord} · ${fill(T.shareOfCost, { p: fmtShare(unusual.cost, total.cost).replace("%", "") })}` : T.recordsWord}
        onValueClick={unusual.count > 0 ? () => onDrill({ unusual: true, sort: "cost" }) : undefined} pressable
        sub={unusual.count > 0 ? `${fill(T.unusualSub, { f: unusual.factor })} · ${T.open} →` : null}>
        <FigureList empty={T.noUnusual}
          rows={(unusual.top || []).map((r) => ({
            key: r.id, label: tx(r.product), title: tx(r.product), value: F.short(r.cost), color: "var(--status-warn)",
          }))} />
      </KPICard>
    </div>
  );
}

function Largest({ data, onOpenRecord }) {
  const T = useBT();
  const F = useBrakFmt();
  const { tx } = useTranslit();
  const rows = data.largest || [];
  const whole = data.total.cost;
  const sum = rows.reduce((a, r) => a + (r.cost || 0), 0);
  const top = Math.max(1, ...rows.map((r) => pctOf(r.cost || 0, whole) || 0));
  const open = (r) => (e) => { if (e.type === "click" || e.key === "Enter" || e.key === " ") { e.preventDefault?.(); onOpenRecord(r); } };
  const usually = (r) => (r.unusual && r.usual_qty != null
    ? fill(T.usually, { q: F.qtyUnit(r.usual_qty < 10 ? Math.round(r.usual_qty * 100) / 100 : Math.round(r.usual_qty), r.unit) }) : null);

  return (
    <TableCard title={T.largestTitle} maxHeight="none" className="h-full"
      right={rows.length > 0 && whole > 0 ? (
        <span className="text-[11px] whitespace-nowrap tabular-nums" style={{ color: "var(--text-3)" }}>
          {fill(T.largestRight, { n: rows.length, p: fmtShare(sum, whole).replace("%", "") })}
        </span>
      ) : null}
      mobile={(
        <div>
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => onOpenRecord(r)}
              className="block w-full text-left px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
              <span className="flex justify-between gap-3 text-sm font-semibold">
                <span className="truncate min-w-0">{tx(r.product)}</span>
                <span className="whitespace-nowrap tabular-nums flex-shrink-0">{F.short(r.cost)}</span>
              </span>
              <span className="flex justify-between gap-3 text-xs mt-1" style={{ color: "var(--text-3)" }}>
                <span className="truncate min-w-0">{dm(r.day)} · {r.cell_code || "—"} · {F.qtyUnit(r.qty, r.unit)}</span>
                <span className="whitespace-nowrap flex-shrink-0" style={r.unusual ? { color: "var(--status-warn)" } : undefined}>
                  {usually(r) || fmtShare(r.cost || 0, whole)}
                </span>
              </span>
            </button>
          ))}
          {!rows.length && <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noData}</p>}
        </div>
      )}>
      <thead>
        <tr>
          <Th label={T.cDate} /><Th label={T.cCell} /><Th label={T.cProduct} />
          <Th label={T.cQty} align="right" /><Th label={T.cCost} align="right" /><Th label={T.cShare} />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} tabIndex={0} role="button" onClick={open(r)} onKeyDown={open(r)} className="cursor-pointer outline-none focus-visible:bg-[var(--bg-inner)]">
            <td className="px-3 py-3 tabular-nums">{dm(r.day)}</td>
            <td className="px-3 py-3">
              {r.cell_code ? <CellLink id={r.cell_id} className="font-semibold">{r.cell_code}</CellLink> : "—"}
            </td>
            <td className="px-3 py-3 max-w-0 w-full truncate" title={tx(r.product)}>{tx(r.product)}</td>
            <td className="px-3 py-3 text-right tabular-nums">
              {r.unusual && <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle" style={{ background: UNUSUAL_HEX }} />}
              {F.qtyUnit(r.qty, r.unit)}
              {usually(r) && <span className="ml-2 text-[11px]" style={{ color: "var(--status-warn)" }}>{usually(r)}</span>}
            </td>
            <td className="px-3 py-3 text-right tabular-nums font-semibold">{F.short(r.cost)}</td>
            <td className="px-3 py-3">
              <span className="flex items-center gap-2">
                <span aria-hidden className="h-1.5 w-16 rounded-full overflow-hidden flex-shrink-0" style={{ background: "var(--bg-inner)" }}>
                  <span className="block h-full rounded-full" style={{ width: `${Math.max(3, ((pctOf(r.cost || 0, whole) || 0) / top) * 100)}%`, background: "var(--brand)" }} />
                </span>
                <span className="tabular-nums text-[11px] w-9 text-right" style={{ color: "var(--text-3)" }}>{fmtShare(r.cost || 0, whole)}</span>
              </span>
            </td>
          </tr>
        ))}
        {!rows.length && <tr><td colSpan={6} className="px-3 py-10 text-center" style={{ color: "var(--text-3)" }}>{T.noData}</td></tr>}
      </tbody>
    </TableCard>
  );
}

// A ranking card: a toggle in its head, rows that open the register.
function RankCard({ title, toggle, rows, empty }) {
  return (
    <div className={`${card} h-full`} style={cardStyle}>
      <SectionHead title={title} right={toggle} />
      {rows.length ? <ul className="[&>li:first-child>button]:border-t-0">{rows}</ul>
        : <p className="px-4 py-10 text-center text-sm" style={{ color: "var(--text-3)" }}>{empty}</p>}
    </div>
  );
}

function Causes({ data, onDrill }) {
  const T = useBT();
  const F = useBrakFmt();
  const [mode, setMode] = useState("cost");
  const rows = useMemo(() => {
    const k = mode === "cost" ? "cost" : "count";
    const all = [...(data.categories || [])].filter((c) => c[k] > 0).sort((a, b) => b[k] - a[k]);
    const head = all.slice(0, CAUSES_TOP);
    const tail = all.slice(CAUSES_TOP);
    const out = head.map((c) => ({ id: `c:${c.key}`, label: F.cause(c.key), keys: [c.key], cost: c.cost, count: c.count }));
    if (tail.length) {
      out.push({
        id: "rest", label: T.rest, keys: tail.map((c) => c.key), rest: true,
        cost: tail.reduce((a, c) => a + c.cost, 0), count: tail.reduce((a, c) => a + c.count, 0),
      });
    }
    const top = Math.max(1, ...out.map((r) => r[k]));
    return out.map((r) => ({ ...r, w: (r[k] / top) * 100 }));
  }, [data.categories, mode, F, T]);

  return (
    <RankCard title={T.causesTitle} empty={T.noData}
      toggle={<SegmentedToggle size="sm" value={mode} onChange={setMode} ariaLabel={T.causesTitle}
        options={[["cost", T.byCost], ["count", T.byCount]]} />}
      rows={rows.map((r) => (
        <RankRow key={r.id} label={r.label} title={r.label} value={r.w} color={r.rest ? FOLD_COLOR : BRAND_HEX}
          valueText={mode === "cost" ? F.short(r.cost) : F.int(r.count)}
          sub={mode === "cost" ? fill(T.recShort, { n: F.int(r.count) }) : F.short(r.cost)}
          onClick={() => onDrill({ category: r.keys, sort: "cost" })} />
      ))} />
  );
}

function Where({ data, onDrill }) {
  const T = useBT();
  const F = useBrakFmt();
  const { tx } = useTranslit();
  const [dim, setDim] = useState("cells");
  const list = dim === "cells" ? (data.cells || []) : (data.products || []);
  const top = Math.max(1, ...list.map((r) => r.cost));
  return (
    <RankCard title={T.whereTitle} empty={T.noData}
      toggle={<SegmentedToggle size="sm" value={dim} onChange={setDim} ariaLabel={T.whereTitle}
        options={[["cells", T.wCells], ["products", T.wProducts]]} />}
      rows={list.filter((r) => r.cost > 0 || r.count > 0).map((r) => {
        const label = dim === "cells" ? cellLabel(r.code, r.brigadir ? F.brig(r.brigadir) : "") : tx(r.name);
        return (
          <RankRow key={dim === "cells" ? r.code : r.name} label={label} title={label} value={(r.cost / top) * 100}
            color={BRAND_HEX} valueText={F.short(r.cost)} sub={fill(T.recShort, { n: F.int(r.count) })}
            onClick={() => onDrill(dim === "cells" ? { cell: [r.code], sort: "cost" } : { product: r.name, sort: "cost" })} />
        );
      })} />
  );
}

// Brigadir × cause, in millions. The tint is the cause's share of THAT
// brigadir's own money, so each row shows where its own loss sits — a tint
// against the page's largest cell would light two cells and grey the rest.
function Matrix({ data }) {
  const T = useBT();
  const F = useBrakFmt();
  const m = data.matrix || { cols: [], rows: [] };
  if (!m.rows.length) return null;
  const hasOther = m.rows.some((r) => r.other >= 50_000);
  const tint = (v, total) => (total > 0 && v >= 50_000 ? { background: `rgba(var(--brand-rgb), ${(0.05 + (v / total) * 0.6).toFixed(3)})` } : undefined);
  const num = (v) => mlnCell(v) ?? <span style={{ color: "var(--text-4)" }}>·</span>;
  const th = "px-3 py-2.5 font-semibold whitespace-nowrap text-right";
  return (
    <div className={card} style={cardStyle}>
      <SectionHead title={T.matrixTitle}
        right={<span className="text-[11px] whitespace-nowrap" style={{ color: "var(--text-3)" }}>{T.mlnUnit}</span>} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums" style={{ color: "var(--text-1)" }}>
          <thead>
            <tr style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
              <th className="px-3 py-2.5 font-semibold text-left sticky left-0 z-10" style={{ background: "var(--bg-inner)" }}>{T.mBrigadir}</th>
              {m.cols.map((c) => <th key={c} className={th}>{F.cause(c)}</th>)}
              {hasOther && <th className={th}>{T.mOther}</th>}
              <th className={th}>{T.mTotal}</th>
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.brigadir} style={{ borderTop: "1px solid var(--bg-card)" }}>
                <td className="px-3 py-2.5 whitespace-nowrap sticky left-0 z-10 max-w-[7.5rem] sm:max-w-[15rem] truncate"
                  style={{ background: "var(--bg-card)" }} title={F.brig(r.brigadir)}>{F.brig(r.brigadir)}</td>
                {r.cells.map((v, i) => (
                  <td key={m.cols[i]} className="px-3 py-2.5 text-right" style={{ ...tint(v, r.total), borderLeft: "1px solid var(--bg-card)" }}>{num(v)}</td>
                ))}
                {hasOther && <td className="px-3 py-2.5 text-right" style={{ ...tint(r.other, r.total), borderLeft: "1px solid var(--bg-card)" }}>{num(r.other)}</td>}
                <td className="px-3 py-2.5 text-right font-semibold" style={{ borderLeft: "1px solid var(--bg-card)" }}>{mlnCell(r.total) ?? "0"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function BrakAnalysis({ data, onDrill, onOpenRecord }) {
  return (
    <div className="space-y-3 lg:space-y-4">
      <Hero data={data} onDrill={onDrill} />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 lg:gap-4">
        <div className="xl:col-span-7 min-w-0"><Largest data={data} onOpenRecord={onOpenRecord} /></div>
        <div className="xl:col-span-5 min-w-0"><Causes data={data} onDrill={onDrill} /></div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 lg:gap-4">
        <div className="xl:col-span-7 min-w-0"><BrakTrend trend={data.trend} /></div>
        <div className="xl:col-span-5 min-w-0"><Where data={data} onDrill={onDrill} /></div>
      </div>
      <Matrix data={data} />
    </div>
  );
}
