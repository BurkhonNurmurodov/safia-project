import { useMemo, useState } from "react";
import TableCard, { EmptyRow, Th, nextSort } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import usePaged from "../../hooks/usePaged";
import Button from "../ui/Button";
import SearchInput from "../ui/SearchInput";
import SegmentedToggle from "../ui/SegmentedToggle";
import { PersonLink } from "../people/peopleUtil";
import useIsMobile from "../../hooks/useIsMobile";
import { Face, PhaseStrip, Verdict } from "./marks";
import { byTrouble, day, dueOf, healthOf, numberOf, oneName, phaseNames, roadOf, useKaizenNames } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

const PAGE = 20;
const STATUSES = ["all", "active", "done", "stopped"];
// the ones in work first, trouble on top; the closed ones newest first, as the Kaizen app lists them
const inOrder = (a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1)
  || (a.status === "active" ? byTrouble(a, b) : 0) || numberOf(b) - numberOf(a);

/** The projects of one iteration (or of every one — `iterationOf` then names
 *  each row's), in the Kaizen app's own columns and their order: number,
 *  project, brigadir, leader, shift, phase, date, state. Its shift manager is
 *  not a column — the shift says as much, and nine columns left the title a
 *  fifth of a laptop's width; the project's window names them. A row opens
 *  the project; the search and the status switch are the list's own. */
export default function ProjectList({ rows, status, onStatus, counts, q, onQ, resetKey, onOpen, onClear, filtered, iterationOf, T }) {
  const { text, person } = useKaizenNames();
  const phone = useIsMobile();
  const [sort, setSort] = useState(null);
  const onSort = (k) => setSort((s) => nextSort(s, k));
  const shift = (p) => (p.shift ? fill(T.shiftN, { n: p.shift.replace(/\D/g, "") }) : "");
  // «Muddat» for a project in work; a closed one shows the day it closed, where the Kaizen app keeps it
  const dated = (p) => (p.status === "active" ? dueOf(p) : p.inactive_since);
  const dateLabel = status === "done" ? T.col.closed : status === "stopped" ? T.col.stopped : T.col.deadline;
  const late = (p) => p.status === "active" && p.reasons.some((r) => r.code === "late");

  const sorted = useMemo(() => {
    const list = [...rows].sort(inOrder);
    if (!sort) return list;
    const val = {
      no: numberOf, title: (p) => text(p.title), iteration: (p) => iterationOf?.(p) ?? "",
      supervisor: (p) => person(p.supervisor) || null, leader: (p) => person(p.responsible) || null, shift: (p) => p.shift || null,
      phase: (p) => p.phase * 1000 + (p.progress ?? 0), date: (p) => dated(p) || null,
      state: (p) => (p.status === "active" ? healthOf[p.health]?.rank ?? 9 : p.status === "completed" ? 20 + Math.min(p.owes.length, 70) : 100),
    }[sort.key];
    const keyed = list.map((p) => [val(p), p]);
    const dir = sort.dir === "asc" ? 1 : -1;
    keyed.sort(([a], [b]) => (a == null ? (b == null ? 0 : 1) : b == null ? -1
      : dir * (typeof a === "number" ? a - b : String(a).localeCompare(String(b)))));
    return keyed.map(([, p]) => p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the namers change with T (the language)
  }, [rows, sort, status, T]);
  const { shown, pager } = usePaged(sorted, `${resetKey}|${sort?.key}|${sort?.dir}`, PAGE);
  const th = { sort, onSort };
  const phaseOf = (p) => `${p.phase}/${p.phases.length} · ${phaseNames(roadOf(p), T)[p.phase - 1]}`;
  const cols = iterationOf ? 9 : 8;
  const empty = (
    <div className="flex flex-col items-center gap-3 text-sm" style={{ color: "var(--text-3)" }}>
      {filtered ? T.noMatch : T.none}
      {filtered && <Button size="md" variant="secondary" onClick={onClear}>{T.clear}</Button>}
    </div>
  );
  const who = (o) => (o ? <PersonLink name={oneName(o)} className="block max-w-full min-w-0 truncate" title={person(o)}>{person(o)}</PersonLink> : <span style={{ color: "var(--text-4)" }}>—</span>);

  return (
    <div>
      <TableCard title={T.listTitle} fixed minWidth={iterationOf ? 1040 : 960} mobileUntil="xl"
        right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{rows.length}</span>}
        toolbar={(
          <>
            <SearchInput value={q} onChange={onQ} placeholder={T.search} className="flex-1 min-w-[10rem] sm:max-w-[22rem]" />
            <SegmentedToggle value={status} onChange={onStatus} className="ml-auto max-sm:w-full" fill={phone}
              options={STATUSES.map((s) => [s, counts && !phone ? `${T.view[s]} · ${counts[s]}` : T.view[s]])} />
          </>
        )}
        mobile={!shown.length ? <div className="py-10">{empty}</div> : (
          <ul className="md:grid md:grid-cols-2">
            {shown.map((p, i) => (
              <li key={p.id} className={i % 2 ? "md:border-l md:border-[var(--border)]" : ""}>
                <button type="button" onClick={() => onOpen(p)} className="press-none flex flex-col gap-1 w-full h-full text-left px-4 py-3 active:bg-[var(--bg-inner)]"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <span className="text-sm font-medium leading-snug line-clamp-2" style={{ color: "var(--text-1)" }}>
                    <span className="mr-1.5 font-normal tabular-nums" style={{ color: "var(--text-3)" }}>#{numberOf(p)}</span>{text(p.title)}
                  </span>
                  <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>{[person(p.responsible), shift(p), iterationOf?.(p), phaseOf(p)].filter(Boolean).join(" · ")}</span>
                  <span className="mt-auto pt-0.5 flex items-center justify-between gap-3 text-[13px]">
                    <span className="min-w-0"><Verdict p={p} T={T} flush /></span>
                    <span className="flex-shrink-0 text-xs tabular-nums" style={{ color: late(p) ? "var(--status-bad)" : "var(--text-3)" }}>{day(dated(p))}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}>
        <thead>
          <tr>
            <Th label="#" k="no" {...th} cls="w-[52px]" />
            <Th label={T.col.project} k="title" {...th} />
            {iterationOf && <Th label={T.f.iteration} k="iteration" {...th} cls="w-[80px]" />}
            <Th label={T.f.supervisor} k="supervisor" {...th} cls="w-[118px]" />
            <Th label={T.col.leader} k="leader" {...th} cls="w-[146px]" />
            <Th label={T.f.shift} k="shift" {...th} cls="w-[76px]" />
            <Th label={T.col.phases} k="phase" {...th} cls="w-[102px]" />
            <Th label={dateLabel} k="date" {...th} cls="w-[96px]" />
            <Th label={T.col.state} k="state" {...th} cls="w-[180px]" />
          </tr>
        </thead>
        <tbody>
          {!shown.length && <EmptyRow colSpan={cols}>{empty}</EmptyRow>}
          {shown.map((p) => (
            <tr key={p.id} onClick={() => onOpen(p)} className="cursor-pointer h-12">
              <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-3)" }}>{numberOf(p) || "—"}</td>
              <td className="px-3 py-2">
                <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p); }} title={text(p.title)}
                  className="press-none block w-full min-w-0 truncate text-left text-[13px] font-medium" style={{ color: "var(--text-1)" }}>{text(p.title)}</button>
              </td>
              {iterationOf && <td className="px-3 py-2 truncate tabular-nums" style={{ color: "var(--text-2)" }}>{iterationOf(p) || "—"}</td>}
              <td className="px-3 py-2">{who(p.supervisor)}</td>
              <td className="px-3 py-2">
                {p.responsible ? (
                  <span className="flex items-center gap-2 min-w-0"><Face who={p.responsible} size={24} />{who(p.responsible)}</span>
                ) : who(null)}
              </td>
              <td className="px-3 py-2 truncate" style={{ color: "var(--text-2)" }}>{shift(p) || <span style={{ color: "var(--text-4)" }}>—</span>}</td>
              <td className="px-3 py-2">
                <span className="flex items-center gap-2 min-w-0" title={phaseOf(p)}>
                  <span className="w-[46px] flex-shrink-0"><PhaseStrip p={p} label={phaseOf(p)} /></span>
                  <span className="tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}>{p.phase}/{p.phases.length}</span>
                </span>
              </td>
              <td className="px-3 py-2 tabular-nums whitespace-nowrap" style={{ color: late(p) ? "var(--status-bad)" : "var(--text-2)" }}>{day(dated(p))}</td>
              <td className="px-3 py-2"><Verdict p={p} T={T} /></td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      <Pagination {...pager} />
      <span className="sr-only" aria-live="polite">{fill(T.projects, { n: rows.length })}</span>
    </div>
  );
}
