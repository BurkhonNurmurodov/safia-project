/**
 * «Ro'yxat» (/defects?tab=register, 2026-12-02) — every defect count written
 * in the period, across every cell the viewer may read, ONE row each: the day,
 * the cell, its brigadir, the SKU, the defect, how much (in the line's own
 * unit), the line's ФАКТ that day and the share of it. Newest first, 50 a page
 * (the register rule); a filter, the period, the search or the sort go back
 * to page 1. A row opens its control sheet on «Kiritish» at that week — from
 * a record to the place it was typed in one click.
 *
 * Fed by `GET /api/defects/overview` (one answer with «Tahlil»).
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ClipboardList } from "lucide-react";
import TableCard, { EmptyRow, Th } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import SearchInput from "../ui/SearchInput";
import Button from "../ui/Button";
import CellLink from "../ui/CellLink";
import { DefectCode, fmtDay } from "./defectsUtil";
import { fill } from "../../pages/defectsText";

const SIZE = 50;
const COLS = 9;
const DESC_FIRST = new Set(["date", "value", "fact", "pct"]);

export default function DefectsRegister({ q, T, t, tl, tx, num, pct, filtered, onClearAll, onOpen }) {
  const data = q.data;
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "date", dir: "desc" });
  const [page, setPage] = useState(1);
  const thisYear = String(new Date().getFullYear());

  const lookup = useMemo(() => {
    const f = data?.facets || { units: [], cells: [], defects: [] };
    return {
      cell: new Map(f.cells.map((c) => [c.id, c])),
      unit: new Map(f.units.map((u) => [u.id, u])),
      defect: new Map(f.defects.map((d) => [d.id, d])),
    };
  }, [data]);

  // Every row with its names resolved once, and the sort and search keys
  // computed once per row — never inside the comparator.
  const rows = useMemo(() => (data?.rows || []).map((r) => {
    const c = lookup.cell.get(r.cell_id);
    const u = lookup.unit.get(r.unit_id);
    const d = lookup.defect.get(r.defect_id);
    const sku = `${tx(r.sku_name)}${r.op ? ` · ${tx(r.op)}` : ""}`;
    const row = {
      ...r, sku, code: c?.code || "", leader: c?.leader ? tl(c.leader) : "",
      unit: u?.name ? tl(u.name) : "", dcode: d?.code || "", dname: d ? tx(d.name) : "",
      who: r.by ? tl(r.by) : "",
      uomLabel: r.uom ? t(`production.uom.${r.uom}`) : "",
    };
    row.hay = [row.sku, r.sap_code, row.code, row.leader, row.unit, row.dcode, row.dname, row.who]
      .join(" ").toLowerCase();
    return row;
  }), [data, lookup, tl, tx, t]);

  const needle = search.trim().toLowerCase();
  const shown = useMemo(() => {
    const list = needle ? rows.filter((r) => r.hay.includes(needle)) : rows.slice();
    const key = {
      date: (r) => r.date, cell: (r) => r.code, unit: (r) => r.unit.toLowerCase(),
      sku: (r) => r.sku.toLowerCase(), defect: (r) => r.dcode, value: (r) => r.value,
      fact: (r) => r.fact ?? -1, pct: (r) => r.pct ?? -1, by: (r) => r.who.toLowerCase(),
    }[sort.key];
    const keyed = list.map((r) => [key(r), r]);
    const dir = sort.dir === "asc" ? 1 : -1;
    keyed.sort((a, b) => (a[0] < b[0] ? -dir : a[0] > b[0] ? dir : b[1].id - a[1].id));
    return keyed.map(([, r]) => r);
  }, [rows, needle, sort]);

  // Back to page 1 on a change of what is listed — keyed on the VALUES, so a
  // refetch after a save keeps the page.
  const listKey = JSON.stringify([data?.period, data?.rows?.length, needle, sort]);
  useEffect(() => { setPage(1); }, [listKey]);

  const onSort = (k) => setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" }
    : { key: k, dir: DESC_FIRST.has(k) ? "desc" : "asc" }));
  const pageRows = shown.slice((page - 1) * SIZE, page * SIZE);
  const qty = (v) => (v == null ? "—" : num(v, 1));
  // When it was typed, on the plant's clock (the server stores UTC).
  const at = (v) => (v ? new Date(v).toLocaleString("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit",
    month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
  const unitTag = (r) => r.uomLabel && <span className="ml-1 text-[11px] font-normal" style={{ color: "var(--text-3)" }}>{r.uomLabel}</span>;
  const empty = !q.isLoading && !q.isError && shown.length === 0;
  const emptyText = needle || filtered ? T.noMatch : T.noData;
  const clear = () => { setSearch(""); onClearAll(); };

  const mobile = (
    <div>
      {q.isLoading && Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="p-3"><div className="h-12 rounded-lg skeleton" style={{ background: "var(--bg-inner)" }} /></div>
      ))}
      {empty && (
        <div className="py-10 px-4 text-center text-sm" style={{ color: "var(--text-3)" }}>
          {emptyText}{(needle || filtered) && <div className="mt-2"><Button size="sm" variant="ghost" onClick={clear}>{T.clearAll}</Button></div>}
        </div>
      )}
      {pageRows.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r)} title={T.openSheet}
          className="w-full text-left px-3 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-inner)] outline-none focus-visible:bg-[var(--bg-inner)]"
          style={{ borderTop: "1px solid var(--border)" }}>
          <span className="flex-1 min-w-0 space-y-1">
            <span className="flex items-center gap-2 min-w-0">
              <DefectCode code={r.dcode} />
              <span className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{r.dname}</span>
            </span>
            <span className="block truncate text-sm" style={{ color: "var(--text-2)" }}>{r.sku}</span>
            <span className="block truncate text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
              {[fmtDay(r.date, thisYear), r.code && `${r.code}${r.leader ? ` · ${r.leader}` : ""}`].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="text-right shrink-0">
            <span className="block text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{qty(r.value)}{unitTag(r)}</span>
            <span className="block text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{r.pct == null ? "" : pct(r.pct)}</span>
          </span>
          <ChevronRight size={14} className="shrink-0" style={{ color: "var(--text-4)" }} />
        </button>
      ))}
    </div>
  );

  return (
    <>
      <TableCard icon={ClipboardList} color="#14b8a6" title={T.regTitle}
        right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
          {data ? fill(T.rowsN, { n: shown.length.toLocaleString("ru-RU") }) : ""}</span>}
        toolbar={<SearchInput value={search} onChange={setSearch} placeholder={T.regSearch} className="w-full sm:w-80" />}
        maxHeight="68vh" minWidth={1040} mobile={mobile} mobileUntil="md" mobileMaxHeight="none">
        <thead>
          <tr>
            <Th label={T.col.date} k="date" sort={sort} onSort={onSort} />
            <Th label={T.col.cell} k="cell" sort={sort} onSort={onSort} />
            <Th label={T.col.unit} k="unit" sort={sort} onSort={onSort} />
            <Th label={T.col.sku} k="sku" sort={sort} onSort={onSort} />
            <Th label={T.col.defect} k="defect" sort={sort} onSort={onSort} />
            <Th label={T.col.brak} k="value" sort={sort} onSort={onSort} align="right" />
            <Th label={T.col.fact} k="fact" sort={sort} onSort={onSort} align="right" />
            <Th label={T.col.pct} k="pct" sort={sort} onSort={onSort} align="right" />
            <Th label={T.col.by} k="by" sort={sort} onSort={onSort} />
          </tr>
        </thead>
        <tbody>
          {q.isLoading && Array.from({ length: 8 }).map((_, i) => (
            <tr key={i}>{Array.from({ length: COLS }).map((__, j) => (
              <td key={j} className="px-3 py-2.5"><div className="h-3 rounded skeleton" style={{ background: "var(--bg-inner)" }} /></td>
            ))}</tr>
          ))}
          {q.isError && (
            <EmptyRow colSpan={COLS}>
              <span style={{ color: "var(--text-3)" }}>{T.loadFail}</span>{" "}
              <Button size="sm" variant="ghost" onClick={() => q.refetch()}>{T.retry}</Button>
            </EmptyRow>
          )}
          {empty && (
            <EmptyRow colSpan={COLS}>
              <span style={{ color: "var(--text-3)" }}>{emptyText}</span>{" "}
              {(needle || filtered) && <Button size="sm" variant="ghost" onClick={clear}>{T.clearAll}</Button>}
            </EmptyRow>
          )}
          {pageRows.map((r) => (
            <tr key={r.id} tabIndex={0} className="cursor-pointer" title={T.openSheet}
              onClick={() => onOpen(r)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(r); }}>
              <td className="px-3 py-2 tabular-nums whitespace-nowrap">{fmtDay(r.date, thisYear)}</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[220px] truncate" title={`${r.code}${r.leader ? ` · ${r.leader}` : ""}`}>
                <CellLink id={r.cell_id}><span className="font-mono font-semibold">{r.code}</span></CellLink>
                {r.leader && <span style={{ color: "var(--text-3)" }}> · {r.leader}</span>}
              </td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[180px] truncate" style={{ color: "var(--text-2)" }} title={r.unit}>{r.unit || "—"}</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[280px] truncate" title={[r.sku, r.sap_code].filter(Boolean).join(" · ")}>{r.sku}</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[240px]" title={`${r.dcode} ${r.dname}`}>
                <span className="flex items-center gap-2 min-w-0">
                  <DefectCode code={r.dcode} />
                  <span className="truncate">{r.dname}</span>
                </span>
              </td>
              <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap font-semibold">{qty(r.value)}{unitTag(r)}</td>
              <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}
                title={r.fact == null ? T.noFact : undefined}>{qty(r.fact)}</td>
              <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{r.pct == null ? "—" : pct(r.pct)}</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[180px] truncate" style={{ color: "var(--text-2)" }}
                title={r.at ? `${r.who} · ${at(r.at)}` : r.who}>{r.who || "—"}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      <Pagination page={page} pageCount={Math.ceil(shown.length / SIZE)} total={shown.length} pageSize={SIZE} onPage={setPage} />
    </>
  );
}
