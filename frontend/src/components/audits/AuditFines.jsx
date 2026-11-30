import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Gavel, Pencil, Trash2, Plus } from "lucide-react";
import TableCard, { Th, EmptyRow } from "../ui/DataTable";
import KPICard from "../ui/KPICard";
import { SplitBar, SplitLegend } from "../ui/Meter";
import ActionMenu from "../ui/ActionMenu";
import ConfirmDialog from "../ui/ConfirmDialog";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import CellLink from "../ui/CellLink";
import ProfileAvatar, { nameToColor } from "../ui/ProfileAvatar";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { cellLabel } from "../../utils/cellName";
import { FOLD_COLOR } from "../../utils/chartPalette";
import { fill } from "../../pages/auditsText";
import { SCORE_COLOR, monthName } from "./fineUtil";

/**
 * «Jarimalar» — the technologists' fines of the period, newest first (the
 * operator's flat table: month · cell · what they did · −x% · who entered it).
 * Above it, what the fines did: how many and whose (each technologist in the
 * hue of their avatar), and how many cells they cost a score.
 */
export default function AuditFines({ data, isLoading, isError, refetch, rows, filtered, onClearAll, onAdd, onEdit,
  onDeleted, T }) {
  const F = T.fines;
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const [del, setDel] = useState(null);
  const rights = data?.rights || {};

  const remove = useMutation({
    mutationFn: (f) => api.delete(`/api/audits/fines/${f.id}`),
    onSuccess: () => { setDel(null); onDeleted(F.deleted); },
  });

  // Cell-months fined, and what their fines did to the score.
  const cards = useMemo(() => {
    const byAuthor = new Map();
    const cellMonths = new Map();
    for (const f of rows) {
      const a = f.author || "—";
      byAuthor.set(a, (byAuthor.get(a) || 0) + 1);
      cellMonths.set(`${f.month}|${f.cell_id}`, f);
    }
    const authors = [...byAuthor.entries()].sort((a, b) => b[1] - a[1])
      .map(([name, n]) => ({ key: name, label: tl(name), value: n, color: nameToColor(name) }));
    const moves = new Map();
    let same = 0;
    for (const f of cellMonths.values()) {
      if (f.score == null || (f.base_score != null && f.score >= f.base_score)) { same += 1; continue; }
      const k = `${f.base_score ?? "—"}→${f.score}`;
      const m = moves.get(k) || { key: k, label: k, value: 0, color: SCORE_COLOR[f.score] || FOLD_COLOR, s: f.base_score ?? 9 };
      m.value += 1;
      moves.set(k, m);
    }
    const dropped = [...moves.values()].sort((a, b) => b.s - a.s);
    const drops = dropped.reduce((s, m) => s + m.value, 0);
    if (same) dropped.push({ key: "same", label: F.unchanged, value: same, color: FOLD_COLOR });
    return { cells: cellMonths.size, authors, drops, dropped };
  }, [rows, tl, F.unchanged]);

  const menu = (f) => {
    if (!rights.write) return <span className="inline-block w-8" aria-hidden />;
    const locked = f.can_edit ? null : F.lockedHint;
    return (
      <ActionMenu label={fill(F.menu, { cell: f.code })} items={[
        { key: "edit", label: F.edit, icon: Pencil, onSelect: () => onEdit(f), disabled: Boolean(locked), title: locked },
        { key: "del", label: F.del, icon: Trash2, tone: "danger", onSelect: () => { remove.reset(); setDel(f); },
          disabled: Boolean(locked), title: locked },
      ]} />
    );
  };
  const author = (f, size = 22) => (
    <span className="inline-flex items-center gap-2 min-w-0">
      <ProfileAvatar name={tl(f.author || "")} colorKey={f.author || ""} profileKey={f.author_key}
        photoVer={f.author_photo} size={size} />
      <span className="truncate">{tl(f.author || "—")}</span>
    </span>
  );
  const COLS = 6;

  if (!isLoading && !isError && !filtered && rows.length === 0) {
    return (
      <EmptyState icon={Gavel} title={F.empty} message="" showUploadLink={false} height="h-72"
        action={rights.write && <Button size="lg" variant="primary" icon={<Plus size={15} />} onClick={onAdd}>{F.title}</Button>} />
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <KPICard label={F.cardCount} value={isLoading ? "—" : rows.length}
          sub={isLoading ? " " : fill(F.cardCountSub, { n: cards.cells })}>
          {cards.authors.length > 0 && <>
            <SplitBar parts={cards.authors} />
            <SplitLegend className="mt-1.5" parts={cards.authors} />
          </>}
        </KPICard>
        <KPICard label={F.cardDrop} value={isLoading ? "—" : cards.drops}
          sub={isLoading ? " " : fill(F.cardDropSub, { n: cards.cells })}>
          {cards.dropped.length > 0 && <>
            <SplitBar parts={cards.dropped} />
            <SplitLegend className="mt-1.5" parts={cards.dropped} />
          </>}
        </KPICard>
      </div>

      <TableCard icon={Gavel} title={F.tab}
        right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{rows.length}</span>}
        maxHeight="68vh"
        mobile={
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {rows.map((f) => (
              <li key={f.id} className="px-3 py-3 space-y-1.5" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center justify-between gap-3">
                  <CellLink id={f.cell_id}>{cellLabel(f.code, tl(f.owner || ""))}</CellLink>
                  <span className="font-semibold tabular-nums" style={{ color: "var(--status-bad)" }}>−{f.pct}%</span>
                </div>
                <div className="text-sm break-words" style={{ color: "var(--text-1)" }}>{tx(f.reason)}</div>
                <div className="flex items-center justify-between gap-3 text-xs" style={{ color: "var(--text-2)" }}>
                  <span className="min-w-0 flex items-center gap-2">{author(f, 20)}<span style={{ color: "var(--text-3)" }}>· {monthName(f.month, t, false)}</span></span>
                  {menu(f)}
                </div>
              </li>
            ))}
            {rows.length === 0 && (
              <li className="px-3 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>
                {T.noMatch}{" "}<Button size="sm" variant="ghost" onClick={onClearAll}>{T.clearAll}</Button>
              </li>
            )}
          </ul>
        }>
        <thead>
          <tr>
            <Th label={F.col.month} />
            <Th label={F.col.cell} />
            <Th label={F.col.reason} />
            <Th label={F.col.fine} align="right" />
            <Th label={F.col.author} />
            <Th label="" />
          </tr>
        </thead>
        <tbody>
          {isLoading && Array.from({ length: 6 }).map((_, i) => (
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
              <span style={{ color: "var(--text-3)" }}>{T.noMatch}</span>{" "}
              <Button size="sm" variant="ghost" onClick={onClearAll}>{T.clearAll}</Button>
            </EmptyRow>
          )}
          {rows.map((f) => (
            <tr key={f.id}>
              <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-2)" }}>{monthName(f.month, t, false)}</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[220px] truncate" title={cellLabel(f.code, tl(f.owner || ""))}>
                <CellLink id={f.cell_id}>{cellLabel(f.code, tl(f.owner || ""))}</CellLink>
              </td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[420px] truncate" title={tx(f.reason)}>{tx(f.reason)}</td>
              <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap font-semibold" style={{ color: "var(--status-bad)" }}>−{f.pct}%</td>
              <td className="px-3 py-2 whitespace-nowrap max-w-[200px]" style={{ color: "var(--text-2)" }}>{author(f)}</td>
              <td className="px-1 py-1 text-right">{menu(f)}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      {del && (
        <ConfirmDialog tone="danger" title={F.delTitle}
          message={`${cellLabel(del.code, tl(del.owner || ""))} · ${monthName(del.month, t)} · −${del.pct}% — ${tx(del.reason)}`}
          confirmLabel={F.del} cancelLabel={F.cancel} loading={remove.isPending}
          error={remove.isError ? (F.err[remove.error?.response?.data?.detail?.code] || F.err.other) : null}
          onCancel={() => setDel(null)} onConfirm={() => remove.mutate(del)} />
      )}
    </div>
  );
}
