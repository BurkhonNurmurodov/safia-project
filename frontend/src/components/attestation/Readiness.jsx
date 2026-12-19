import { useEffect, useMemo, useState } from "react";
import { ListChecks, Users } from "lucide-react";
import TableCard, { Th, EmptyRow, SectionHead } from "../ui/DataTable";
import { RankRow } from "../ui/Meter";
import Pagination from "../ui/Pagination";
import Button from "../ui/Button";
import CellLink from "../ui/CellLink";
import { useTranslit } from "../../utils/transliterate";
import { fold } from "./search";
import { SECTIONS, StateMark, share } from "./attestUtil";
import { fill } from "../../pages/attestationText";

const SIZE = 50;
const ORDER = { fail: 0, open: 1, none: 2, pass: 3 };

/**
 * «Tayyorlik» — everybody tested, a mark per section, the people who failed
 * first. The sections card above it is the table's section filter: its rows
 * are the sections, weakest first, each its pass rate and how many failed.
 */
export default function Readiness({ B, T, q, onPerson, onClearAll, section, setSection }) {
  const { tl } = useTranslit();
  const [page, setPage] = useState(1);
  const secs = useMemo(() => [...(B.sections || [])].filter((s) => s.took > 0)
    .sort((a, b) => share(a.passed, a.took) - share(b.passed, b.took) || b.failed - a.failed), [B.sections]);

  const rows = useMemo(() => {
    const words = fold(q).split(" ").filter(Boolean);
    let list = B.people.filter((p) => !words.length || words.every((w) => fold(tl(p.name)).includes(w) || fold(p.name).includes(w)));
    if (section) {
      list = list.filter((p) => p.sections[section] && p.sections[section].state !== "none");
      list = [...list].sort((a, b) => ORDER[a.sections[section].state] - ORDER[b.sections[section].state]);
    }
    return list;
  }, [B.people, q, section, tl]);
  useEffect(() => setPage(1), [q, section, B.people]);
  const pages = Math.max(1, Math.ceil(rows.length / SIZE));
  const shown = rows.slice((page - 1) * SIZE, page * SIZE);
  const cols = 3 + SECTIONS.length;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={ListChecks} title={T.secTitle}
          right={section && <Button size="sm" variant="ghost" onClick={() => setSection(null)}>{T.secAll}</Button>} />
        <ul className="grid xl:grid-cols-2 xl:[&>li:nth-child(odd)]:border-r xl:[&>li:nth-child(odd)]:border-[var(--border)]">
          {secs.map((s) => {
            const rate = share(s.passed, s.took);
            return (
              <RankRow key={s.section} stack label={T.section[s.section]} value={rate} color="#22c55e"
                valueText={`${rate} %`} sub={s.failed ? fill(T.secFail, { n: s.failed }) : null}
                title={fill(T.secRow, { p: s.passed, t: s.took, f: share(s.first_try, s.took) })}
                pressed={section === s.section} onClick={() => setSection(section === s.section ? null : s.section)} />
            );
          })}
        </ul>
      </div>

      <div>
        <TableCard icon={Users} title={section ? `${T.readyTitle} · ${T.section[section]}` : T.readyTitle}
          subtitle={T.readySub} right={<span className="tabular-nums">{rows.length}</span>}
          mobile={(
            <ul>
              {shown.map((p) => (
                <li key={p.key}>
                  <button type="button" onClick={() => onPerson(p)} className="w-full text-left px-4 py-3"
                    style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium truncate" style={{ color: "var(--text-1)" }}>{tl(p.name)}</span>
                      <span className="text-xs tabular-nums flex-shrink-0" style={{ color: "var(--text-3)" }}>{p.cell_code || "—"}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-7 gap-1">
                      {SECTIONS.map((s) => (
                        <span key={s} className="flex flex-col items-center gap-0.5">
                          <StateMark v={p.sections[s]} T={T} />
                          <span className="text-[9px] truncate max-w-full" style={{ color: "var(--text-3)" }}>{T.short[s]}</span>
                        </span>
                      ))}
                    </div>
                  </button>
                </li>
              ))}
              {!shown.length && <li className="px-4 py-10 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noMatch}</li>}
            </ul>
          )}>
          <thead>
            <tr>
              <Th label={T.col.person} />
              <Th label={T.col.cell} />
              <Th label={T.col.unit} />
              {SECTIONS.map((s) => (
                <Th key={s} label={T.short[s]} hint={T.section[s]} align="center" />
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.key} className="cursor-pointer" onClick={() => onPerson(p)}>
                <td className="px-3 py-2 font-medium max-w-[240px] truncate" title={tl(p.name)}>{tl(p.name)}</td>
                <td className="px-3 py-2 tabular-nums">
                  {p.cell_id ? <CellLink id={p.cell_id}>{p.cell_code}</CellLink> : <span style={{ color: "var(--text-4)" }}>—</span>}
                </td>
                <td className="px-3 py-2 max-w-[180px] truncate" style={{ color: "var(--text-2)" }}>{p.brigadir ? tl(p.brigadir) : "—"}</td>
                {SECTIONS.map((s) => (
                  <td key={s} className="px-2 py-2 text-center"
                    style={section === s ? { background: "var(--bg-inner)" } : undefined}>
                    <StateMark v={p.sections[s]} T={T} />
                  </td>
                ))}
              </tr>
            ))}
            {!shown.length && (
              <EmptyRow colSpan={cols}>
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
