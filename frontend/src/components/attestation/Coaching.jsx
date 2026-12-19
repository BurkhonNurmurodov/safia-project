import { useEffect, useMemo, useState } from "react";
import { LifeBuoy, ListX } from "lucide-react";
import TableCard, { Th, EmptyRow, SectionHead } from "../ui/DataTable";
import { RankRow } from "../ui/Meter";
import Pagination from "../ui/Pagination";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import CellLink from "../ui/CellLink";
import { useTranslit } from "../../utils/transliterate";
import { fold } from "./search";
import { GuideLink, SECTIONS, fmtDay, pctText } from "./attestUtil";
import { fill } from "../../pages/attestationText";

const SIZE = 50;

/**
 * «Yordam kerak» — every test somebody took and did not pass, the hardest
 * first (most attempts, then the lowest best score), each with the guide that
 * teaches its section. The card above it ranks the sections by how many
 * people they stopped — a row narrows the list to its section.
 */
export default function Coaching({ B, T, q, onPerson, onClearAll, section, setSection }) {
  const { tl, tx } = useTranslit();
  const [page, setPage] = useState(1);
  const all = B.coaching || [];

  const stuck = useMemo(() => {
    const by = {};
    for (const r of all) (by[r.section] ||= new Set()).add(r.key);
    const list = SECTIONS.filter((s) => by[s]).map((s) => ({ section: s, n: by[s].size }));
    return list.sort((a, b) => b.n - a.n);
  }, [all]);
  const top = stuck[0]?.n || 1;

  const rows = useMemo(() => {
    const words = fold(q).split(" ").filter(Boolean);
    return all.filter((r) => (!section || r.section === section)
      && (!words.length || words.every((w) => fold(tl(r.name)).includes(w) || fold(r.name).includes(w))));
  }, [all, q, section, tl]);
  useEffect(() => setPage(1), [q, section, all]);
  const pages = Math.max(1, Math.ceil(rows.length / SIZE));
  const shown = rows.slice((page - 1) * SIZE, page * SIZE);

  if (!all.length) {
    return (
      <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <EmptyState icon={LifeBuoy} title={T.noHelp} message="" showUploadLink={false} height="h-64" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={LifeBuoy} title={T.stuckTitle}
          right={section && <Button size="sm" variant="ghost" onClick={() => setSection(null)}>{T.secAll}</Button>} />
        <ul className="grid xl:grid-cols-2 xl:[&>li:nth-child(odd)]:border-r xl:[&>li:nth-child(odd)]:border-[var(--border)]">
          {stuck.map((s) => (
            <RankRow key={s.section} stack label={T.section[s.section]} value={(100 * s.n) / top} color="#ef4444"
              valueText={fill(T.stuckRow, { n: s.n })} pressed={section === s.section}
              onClick={() => setSection(section === s.section ? null : s.section)} />
          ))}
        </ul>
      </div>

      <div>
        <TableCard icon={ListX} title={section ? `${T.helpTitle} · ${T.section[section]}` : T.helpTitle}
          subtitle={T.helpSub} right={<span className="tabular-nums">{rows.length}</span>}
          mobile={(
            <ul>
              {shown.map((r, i) => (
                <li key={`${r.key}-${r.section}-${r.test}-${i}`}>
                  <button type="button" onClick={() => onPerson(r)} className="w-full text-left px-4 py-3"
                    style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium truncate" style={{ color: "var(--text-1)" }}>{tl(r.name)}</span>
                      <span className="text-xs font-semibold tabular-nums flex-shrink-0" style={{ color: "var(--status-bad)" }}>
                        {fill(T.attemptsN, { n: r.attempts ?? "—" })}
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                      <span className="truncate">{T.section[r.section]} · {r.test ? tx(r.test) : T.level[r.level] || "—"}</span>
                      <span className="tabular-nums flex-shrink-0">{pctText(r.pct)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}>
          <thead>
            <tr>
              <Th label={T.col.person} />
              <Th label={T.col.cell} />
              <Th label={T.col.unit} />
              <Th label={T.col.section} />
              <Th label={T.col.test} />
              <Th label={T.col.level} />
              <Th label={T.col.best} align="right" />
              <Th label={T.col.attempts} align="right" />
              <Th label={T.col.last} />
              <Th label={T.col.material} />
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`${r.key}-${r.section}-${r.test}-${i}`} className="cursor-pointer" onClick={() => onPerson(r)}>
                <td className="px-3 py-2 font-medium max-w-[220px] truncate" title={tl(r.name)}>{tl(r.name)}</td>
                <td className="px-3 py-2 tabular-nums">
                  {r.cell_id ? <CellLink id={r.cell_id}>{r.cell_code}</CellLink> : <span style={{ color: "var(--text-4)" }}>—</span>}
                </td>
                <td className="px-3 py-2 max-w-[160px] truncate" style={{ color: "var(--text-2)" }}>{r.brigadir ? tl(r.brigadir) : "—"}</td>
                <td className="px-3 py-2">{T.section[r.section] || r.section}</td>
                <td className="px-3 py-2 max-w-[220px] truncate" title={r.test ? tx(r.test) : undefined}>{r.test ? tx(r.test) : "—"}</td>
                <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>{T.level[r.level] || r.level || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{pctText(r.pct)}</td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold" style={{ color: "var(--status-bad)" }}>{r.attempts ?? "—"}</td>
                <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>{fmtDay(r.last_at)}</td>
                <td className="px-3 py-2"><GuideLink section={r.section} T={T} /></td>
              </tr>
            ))}
            {!shown.length && (
              <EmptyRow colSpan={10}>
                <div className="text-sm" style={{ color: "var(--text-3)" }}>{T.noMatch}</div>
                <Button size="md" variant="secondary" className="mt-3" onClick={onClearAll}>{T.clearAll}</Button>
              </EmptyRow>
            )}
          </tbody>
        </TableCard>
        <Pagination page={page} pageCount={pages} total={rows.length} pageSize={SIZE} onPage={setPage} />
      </div>
    </div>
  );
}
