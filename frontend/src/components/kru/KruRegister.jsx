import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, ChevronRight, ClipboardList, ArrowRight } from "lucide-react";
import TableCard, { Th, EmptyRow } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import SearchInput from "../ui/SearchInput";
import CellLink from "../ui/CellLink";
import AuditPhotos from "../audits/AuditPhotos";
import api from "../../utils/api";
import { useTranslit } from "../../utils/transliterate";
import { fill } from "../../pages/kruText";
import { bandColor, filterParams, fmtDay, fmtPct, isFiltered, placeLabel, unitLabel } from "./kruUtil";

/**
 * «Ro'yxat» — every minus KRU wrote, one row each, newest first, 50 a page
 * (the register rule). A row carries the whole record on one line: when,
 * where (the cell as code · leader, an area by its panel name), whose, the
 * AUDIT's score — the same on every minus of that audit, printed as the
 * audit's — the question's own score, section, question, comment, photos,
 * TOP and inspector. A row opens the record with its photos and the way to
 * every other minus of the same audit. Below md a minus is a card instead —
 * the question, where and when, the audit's score — never a table scrolled
 * sideways to reach the question.
 */

const SIZE = 50;
const PHOTOS = "/api/kru-audits/photo";

export default function KruRegister({ period, f, q, setQ, T, onClearAll, onOpen }) {
  const { tx, tl } = useTranslit();
  const [sort, setSort] = useState({ key: "day", dir: "desc" });
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [qDeb, setQDeb] = useState(q);

  useEffect(() => { const t = setTimeout(() => setQDeb(q), 300); return () => clearTimeout(t); }, [q]);
  const filterKey = JSON.stringify([period, f, qDeb, sort]);
  useEffect(() => { setPage(1); }, [filterKey]);

  const params = { ...period, ...filterParams(f), q: qDeb || undefined, sort: sort.key, dir: sort.dir, page, size: SIZE };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["kru-rows", params],
    queryFn: () => api.get("/api/kru-audits/rows", { params }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });

  const onSort = (k) => setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" }
    : { key: k, dir: k === "day" || k === "top" ? "desc" : "asc" }));
  const rows = data?.rows || [];
  const where = (r) => r.places.map((p) => placeLabel(p, tl, tx)).join(", ") || "—";
  const whose = (r) => [...new Set(r.places.map((p) => unitLabel({ key: p.unit, kind: p.unit.startsWith("m:") ? "brig" : p.unit,
    name: p.brigadir }, T, tl)))].join(", ");
  const shiftOf = (r) => [...new Set(r.places.map((p) => p.shift).filter(Boolean))].join(", ");
  const filtered = isFiltered(f) || qDeb;
  const COLS = 12;
  const cell = "px-3 py-2 whitespace-nowrap";
  const empty = !isLoading && !isError && rows.length === 0;

  const mobile = (
    <div>
      {isLoading && Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="p-3"><div className="h-12 rounded-lg skeleton" style={{ background: "var(--bg-inner)" }} /></div>
      ))}
      {isError && (
        <div className="py-10 px-4 text-center text-sm" style={{ color: "var(--text-3)" }}>
          {T.loadFail}<div className="mt-2"><Button size="sm" variant="ghost" onClick={() => refetch()}>{T.retry}</Button></div>
        </div>
      )}
      {empty && (
        <div className="py-10 px-4 text-center text-sm" style={{ color: "var(--text-3)" }}>
          {filtered ? T.noMatch : T.noData}
          {filtered && <div className="mt-2"><Button size="sm" variant="ghost" onClick={onClearAll}>{T.clearAll}</Button></div>}
        </div>
      )}
      {rows.map((r) => (
        <button key={r.id} type="button" onClick={() => setOpen(r)}
          className="w-full text-left px-3 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-inner)] outline-none focus-visible:bg-[var(--bg-inner)]"
          style={{ borderTop: "1px solid var(--border)" }}>
          <span className="flex-1 min-w-0 space-y-1">
            <span className="block truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{tx(r.question || "—")}</span>
            <span className="block truncate text-xs" style={{ color: "var(--text-2)" }}>
              {[where(r), whose(r)].filter(Boolean).join(" · ")}
            </span>
            <span className="flex items-center gap-2 text-xs tabular-nums min-w-0" style={{ color: "var(--text-3)" }}>
              <span className="shrink-0">{fmtDay(r.day)}</span>
              {r.task && <span className="truncate">{tx(r.task)}</span>}
              {r.top != null && <span className="shrink-0">TOP {r.top}</span>}
              {r.photos?.length > 0 && (
                <span className="shrink-0 inline-flex items-center gap-1" aria-label={fill(T.photoN, { n: r.photos.length })}>
                  <Camera size={12} aria-hidden />{r.photos.length}
                </span>
              )}
            </span>
          </span>
          <span className="text-right shrink-0">
            <span className="flex items-center justify-end gap-1.5 text-sm font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
              <span aria-hidden className="w-1.5 h-1.5 rounded-full" style={{ background: bandColor(r.total) }} />
              {fmtPct(r.total)}
            </span>
            <span className="block text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{T.col.rating}: {fmtPct(r.rating)}</span>
          </span>
          <ChevronRight size={14} className="shrink-0" style={{ color: "var(--text-4)" }} />
        </button>
      ))}
    </div>
  );

  return (
    <>
      <TableCard icon={ClipboardList} title={T.list}
        right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
          {data ? fill(T.rowsN, { n: data.total.toLocaleString("ru-RU") }) : ""}</span>}
        toolbar={<SearchInput value={q} onChange={setQ} placeholder={T.search} clearLabel={T.clear}
          className="w-full sm:w-80" />}
        maxHeight="68vh" mobile={mobile} mobileUntil="md" mobileMaxHeight="none">
        <thead>
          <tr>
            <Th label={T.col.day} k="day" sort={sort} onSort={onSort} />
            <Th label={T.col.place} k="place" sort={sort} onSort={onSort} />
            <Th label={T.col.unit} />
            <Th label={T.col.shift} align="right" />
            <Th label={T.col.total} k="total" sort={sort} onSort={onSort} align="right" />
            <Th label={T.col.rating} k="rating" sort={sort} onSort={onSort} align="right" />
            <Th label={T.col.task} k="task" sort={sort} onSort={onSort} />
            <Th label={T.col.question} k="question" sort={sort} onSort={onSort} />
            <Th label={T.col.comment} />
            <Th label={T.col.photo} align="right" />
            <Th label={T.col.top} k="top" sort={sort} onSort={onSort} align="right" />
            <Th label={T.col.inspector} k="inspector" sort={sort} onSort={onSort} />
          </tr>
        </thead>
        <tbody>
          {isLoading && Array.from({ length: 8 }).map((_, i) => (
            <tr key={i}>{Array.from({ length: COLS }).map((__, j) => (
              <td key={j} className="px-3 py-2.5"><div className="h-3 rounded skeleton" style={{ background: "var(--bg-inner)" }} /></td>
            ))}</tr>
          ))}
          {isError && (
            <EmptyRow colSpan={COLS}>
              <span style={{ color: "var(--text-3)" }}>{T.loadFail}</span>{" "}
              <Button size="sm" variant="ghost" onClick={() => refetch()}>{T.retry}</Button>
            </EmptyRow>
          )}
          {!isLoading && !isError && rows.length === 0 && (
            <EmptyRow colSpan={COLS}>
              <span style={{ color: "var(--text-3)" }}>{filtered ? T.noMatch : T.noData}</span>{" "}
              {filtered && <Button size="sm" variant="ghost" onClick={onClearAll}>{T.clearAll}</Button>}
            </EmptyRow>
          )}
          {rows.map((r) => (
            <tr key={r.id} tabIndex={0} className="cursor-pointer" onClick={() => setOpen(r)}
              onKeyDown={(e) => { if (e.key === "Enter") setOpen(r); }}>
              <td className={`${cell} tabular-nums`}>{fmtDay(r.day)}</td>
              <td className={`${cell} max-w-[220px] truncate`} title={where(r)}>
                {r.places.map((p, i) => (
                  <span key={p.key}>{i > 0 && ", "}
                    {p.cell ? <CellLink id={p.cell.id}>{placeLabel(p, tl, tx)}</CellLink> : placeLabel(p, tl, tx)}
                  </span>
                ))}
              </td>
              <td className={`${cell} max-w-[160px] truncate`} style={{ color: "var(--text-2)" }} title={whose(r)}>{whose(r)}</td>
              <td className={`${cell} text-right tabular-nums`} style={{ color: "var(--text-2)" }}>{shiftOf(r)}</td>
              <td className={`${cell} text-right tabular-nums font-medium`}>
                <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle" style={{ background: bandColor(r.total) }} />
                {fmtPct(r.total)}
              </td>
              <td className={`${cell} text-right tabular-nums`} style={{ color: "var(--text-2)" }}>{fmtPct(r.rating)}</td>
              <td className={`${cell} max-w-[180px] truncate`} title={tx(r.task || "")}>{tx(r.task || "—")}</td>
              <td className={`${cell} max-w-[320px] truncate`} title={tx(r.question || "")}>{tx(r.question || "—")}</td>
              <td className={`${cell} max-w-[240px] truncate`} style={{ color: "var(--text-2)" }} title={tx(r.comment || "")}>{tx(r.comment || "")}</td>
              <td className={`${cell} text-right tabular-nums`} style={{ color: "var(--text-2)" }}>
                {r.photos?.length > 0 && (
                  <span className="inline-flex items-center gap-1" title={fill(T.photoN, { n: r.photos.length })}
                    aria-label={fill(T.photoN, { n: r.photos.length })}>
                    <Camera size={14} aria-hidden style={{ color: "var(--text-3)" }} />{r.photos.length}
                  </span>
                )}
              </td>
              <td className={`${cell} text-right tabular-nums`} style={{ color: "var(--text-2)" }}>{r.top != null ? `TOP ${r.top}` : ""}</td>
              <td className={`${cell} max-w-[180px] truncate`} style={{ color: "var(--text-2)" }} title={tl(r.inspector || "")}>{tl(r.inspector || "—")}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {data && (
        <Pagination page={page} pageCount={Math.ceil(data.total / SIZE)} total={data.total} pageSize={SIZE} onPage={setPage} />
      )}

      {open && (
        <Modal open onClose={() => setOpen(null)} title={tx(open.question || T.detailTitle)}
          subtitle={[fmtDay(open.day), where(open), tl(open.inspector || "")].filter(Boolean).join(" · ")}
          footer={<Button variant="secondary" onClick={() => setOpen(null)}>{T.close}</Button>}>
          {open.photos?.length > 0 && <AuditPhotos key={open.id} photos={open.photos} T={T} base={PHOTOS} />}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {[
              [T.col.total, (
                <span key="t" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="tabular-nums font-semibold">
                    <span aria-hidden className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: bandColor(open.total) }} />
                    {fmtPct(open.total)}
                  </span>
                  <span style={{ color: "var(--text-3)" }}>{fill(T.inAudit, { n: open.in_audit })}</span>
                  {open.in_audit > 1 && open.places.length > 0 && (
                    <Button size="sm" variant="ghost" icon={<ArrowRight size={14} />}
                      onClick={() => { setOpen(null); onOpen({ place: open.places.map((p) => p.key), day: open.day }); }}>
                      {T.inAuditOpen}
                    </Button>
                  )}
                </span>
              )],
              [T.col.rating, <span key="r" className="tabular-nums">{fmtPct(open.rating)}</span>],
              [T.col.task, tx(open.task || "—")],
              [T.col.comment, tx(open.comment || "—")],
              open.top != null && [T.col.top, `TOP ${open.top}`],
              [T.col.unit, whose(open) || "—"],
              shiftOf(open) && [T.col.shift, shiftOf(open)],
            ].filter(Boolean).map(([k, v]) => (
              <div key={k} className="contents">
                <dt style={{ color: "var(--text-3)" }}>{k}</dt>
                <dd className="min-w-0 break-words" style={{ color: "var(--text-1)" }}>{v}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </>
  );
}
