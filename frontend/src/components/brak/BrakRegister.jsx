// «Brak hisoboti» → «Ro'yxat»: the register itself. Tens of thousands of rows,
// so the SERVER pages, searches and sorts (GET /api/brak/records, 50 a page);
// a filter, period, search or sort change goes back to page 1. Every row is
// one line high; a row opens its record. The columns are the reader's own
// (ColumnsPicker, kept per profile by the page) and the workbook mirrors them.
import { useEffect, useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import TableCard, { Th, EmptyRow } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import SearchInput from "../ui/SearchInput";
import ColumnsPicker from "../ui/ColumnsPicker";
import CellLink from "../ui/CellLink";
import { SkeletonBlock } from "../ui/Skeleton";
import api from "../../utils/api";
import { useTranslit } from "../../utils/transliterate";
import { nameCase } from "../../utils/personName";
import { useBT, useBrakFmt, fill, dm, dmy, COLUMNS, COL_BY_KEY, UNUSUAL_HEX } from "./brakUtil";

const PAGE_SIZE = 50;
const SORTABLE = new Set(["day", "qty", "cost"]);
const RIGHT = new Set(["qty", "cost", "price", "real_price", "usual_qty"]);
// One line per row: every column has a width, the product takes what is left.
const WIDTH = {
  day: 104, cell_code: 86, brigadir: 124, qty: 100, cost: 112, category: 128, reason: 138, guilty: 124,
  decision: 144, paid_by: 104, direction: 124, branch: 130, price: 104, real_price: 110, usual_qty: 116,
  made_on: 108, best_before: 112, batch_no: 92, sap_code: 112, reporter: 148,
};
const PRODUCT_MIN = 200;

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export default function BrakRegister({
  scope, drill, sort, onSort, q, setQ, colCfg, visible, onColsChange, onOpenRecord, onClear,
}) {
  const T = useBT();
  const F = useBrakFmt();
  const { tl, tx } = useTranslit();
  const qNow = useDebounced(q.trim(), 350);

  const base = useMemo(() => ({
    ...scope,
    ...(drill.unusual ? { unusual: true } : null),
    ...(drill.unpriced ? { unpriced: true } : null),
    ...(drill.product ? { product: drill.product } : null),
    ...(qNow ? { q: qNow } : null),
    sort: sort.key, dir: sort.dir,
  }), [scope, drill, qNow, sort]);
  // The page belongs to the list it was opened on: any other list starts at 1.
  const listKey = JSON.stringify(base);
  const [at, setAt] = useState({ key: listKey, page: 1 });
  const page = at.key === listKey ? at.page : 1;
  const params = useMemo(() => ({ ...base, page, size: PAGE_SIZE }), [base, page]);

  const { data, isPending, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ["brak", "records", params],
    queryFn: () => api.get("/api/brak/records", { params }).then((r) => r.data),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const rows = data?.rows || [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const narrowed = !!(qNow || drill.unusual || drill.unpriced || drill.product);
  const pickerCols = useMemo(() => COLUMNS.map((c) => ({ key: c.key, label: T[c.label], locked: !!c.locked })), [T]);
  const minWidth = visible.reduce((a, k) => a + (WIDTH[k] ?? PRODUCT_MIN), 0);

  const cell = (r, k) => {
    switch (k) {
      case "day": return <>{dm(r.day)}{r.time && <span className="ml-1.5" style={{ color: "var(--text-3)" }}>{r.time}</span>}</>;
      case "cell_code": return r.cell_code ? <CellLink id={r.cell_id} className="font-semibold">{r.cell_code}</CellLink> : "—";
      case "brigadir": return r.brigadir ? F.brig(r.brigadir) : "—";
      case "product": return tx(r.product);
      case "qty": return (
        <>
          {r.unusual && <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle" style={{ background: UNUSUAL_HEX }} />}
          {F.qty(r.qty)} <span style={{ color: "var(--text-3)" }}>{F.unit(r.unit)}</span>
        </>
      );
      case "cost": return r.cost == null
        ? <span style={{ color: "var(--text-3)" }}>{T.notPriced}</span>
        : <b className="font-semibold">{F.sum(r.cost)}</b>;
      case "category": return F.cause(r.category);
      case "reason": return r.reason ? tx(r.reason) : "—";
      case "guilty": return r.guilty ? tx(r.guilty) : "—";
      case "decision": return r.decision === "other" && r.decision_raw ? tx(r.decision_raw) : F.dec(r.decision);
      case "paid_by": return F.paid(r.paid_by);
      case "direction": return r.direction ? tx(r.direction) : "—";
      case "branch": return r.branch ? tx(r.branch) : "—";
      case "price": return r.price == null ? "—" : F.sum(r.price);
      case "real_price": return r.real_price == null ? "—" : F.sum(r.real_price);
      case "usual_qty": return r.usual_qty == null ? "—" : F.qtyUnit(Math.round(r.usual_qty * 100) / 100, r.unit);
      case "made_on": return r.made_on ? dmy(r.made_on) : "—";
      case "best_before": return r.best_before ? dmy(r.best_before) : "—";
      case "batch_no": return r.batch_no || "—";
      case "sap_code": return r.sap_code || "—";
      case "reporter": return r.reporter ? tl(nameCase(r.reporter)) : "—";
      default: return "—";
    }
  };
  // What a cut cell says whole on hover (only the text columns can be cut).
  const tip = (r, k) => {
    if (k === "product") return tx(r.product);
    if (k === "reason" && r.reason) return tx(r.reason);
    if (k === "guilty" && r.guilty) return tx(r.guilty);
    if (k === "brigadir" && r.brigadir) return F.brig(r.brigadir);
    if (k === "decision") return r.decision === "other" && r.decision_raw ? tx(r.decision_raw) : F.dec(r.decision);
    if (k === "qty" && r.unusual && r.usual_qty != null) {
      return fill(T.usually, { q: F.qtyUnit(Math.round(r.usual_qty * 100) / 100, r.unit) });
    }
    return undefined;
  };
  const open = (r) => (e) => {
    if (e.type === "click" || e.key === "Enter" || e.key === " ") { e.preventDefault?.(); onOpenRecord(r); }
  };

  const nothing = (
    <div className="py-6">
      <div className="text-sm font-medium" style={{ color: "var(--text-2)" }}>{isError ? T.loadError : T.regEmpty}</div>
      <div className="text-xs mt-1" style={{ color: "var(--text-3)" }}>{isError ? T.loadErrorMsg : narrowed ? T.regEmptyMsg : ""}</div>
      {(isError || narrowed) && (
        <button type="button" onClick={isError ? () => refetch() : onClear}
          className="mt-2 text-xs font-semibold underline underline-offset-2 min-h-[36px] px-2" style={{ color: "var(--brand-text)" }}>
          {isError ? T.retry : T.clearPicks}
        </button>
      )}
    </div>
  );

  return (
    <div style={{ opacity: isPlaceholderData ? 0.6 : 1, transition: "opacity 150ms" }} aria-busy={isPlaceholderData}>
      <TableCard title={T.regTitle} fixed minWidth={minWidth}
        right={(
          <span className="text-[11px] tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
            {data ? fill(T.regSum, { n: F.int(total), x: F.money(data.cost) }) : " "}
          </span>
        )}
        toolbar={(
          <>
            <SearchInput value={q} onChange={setQ} placeholder={T.searchPh} aria-label={T.searchPh}
              className="w-full sm:w-80" inputClassName="text-sm max-sm:text-base pl-8 pr-7 py-2" />
            <ColumnsPicker columns={pickerCols} order={colCfg.order} hidden={colCfg.hidden} onChange={onColsChange}
              className="ml-auto max-sm:hidden" />
          </>
        )}
        mobile={(
          <div>
            {isPending && !data && Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                <SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="h-3 w-1/2 mt-2" />
              </div>
            ))}
            {rows.map((r, i) => (
              <button key={r.id} type="button" onClick={() => onOpenRecord(r)}
                className="block w-full text-left px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                <span className="flex justify-between gap-3 text-sm font-semibold">
                  <span className="truncate min-w-0">{tx(r.product)}</span>
                  <span className="whitespace-nowrap tabular-nums flex-shrink-0">
                    {r.unusual && <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle" style={{ background: UNUSUAL_HEX }} />}
                    {r.cost == null ? <span className="font-normal" style={{ color: "var(--text-3)" }}>{T.notPriced}</span> : F.sum(r.cost)}
                  </span>
                </span>
                <span className="flex justify-between gap-3 text-xs mt-1" style={{ color: "var(--text-3)" }}>
                  <span className="truncate min-w-0">{dm(r.day)}{r.time ? ` ${r.time}` : ""} · {r.cell_code || "—"} · {F.qtyUnit(r.qty, r.unit)}</span>
                  <span className="truncate flex-shrink-0 max-w-[45%]">{F.cause(r.category)}</span>
                </span>
              </button>
            ))}
            {!isPending && !rows.length && <div className="px-4 text-center">{nothing}</div>}
          </div>
        )}>
        <colgroup>
          {visible.map((k) => <col key={k} style={WIDTH[k] ? { width: WIDTH[k] } : undefined} />)}
        </colgroup>
        <thead>
          <tr>
            {visible.map((k) => (
              <Th key={k} label={T[COL_BY_KEY[k].label]} k={SORTABLE.has(k) ? k : undefined} sort={sort}
                onSort={SORTABLE.has(k) ? onSort : undefined} align={RIGHT.has(k) ? "right" : "left"} />
            ))}
          </tr>
        </thead>
        <tbody>
          {isPending && !data && Array.from({ length: 12 }).map((_, i) => (
            <tr key={i}>
              {visible.map((k) => <td key={k} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>)}
            </tr>
          ))}
          {rows.map((r) => (
            <tr key={r.id} tabIndex={0} role="button" onClick={open(r)} onKeyDown={open(r)}
              className="cursor-pointer outline-none focus-visible:bg-[var(--bg-inner)]">
              {visible.map((k) => (
                <td key={k} title={tip(r, k)}
                  className={`px-3 py-2.5 truncate ${RIGHT.has(k) ? "text-right tabular-nums" : k === "day" ? "tabular-nums" : ""}`}>
                  {cell(r, k)}
                </td>
              ))}
            </tr>
          ))}
          {!isPending && !rows.length && <EmptyRow colSpan={visible.length} className="py-6">{nothing}</EmptyRow>}
        </tbody>
      </TableCard>
      <div className="mt-3">
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={PAGE_SIZE}
          onPage={(p) => setAt({ key: listKey, page: p })} />
      </div>
    </div>
  );
}
