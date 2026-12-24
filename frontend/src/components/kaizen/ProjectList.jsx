import { useMemo, useState } from "react";
import TableCard, { EmptyRow, Th, nextSort } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import Button from "../ui/Button";
import SearchInput from "../ui/SearchInput";
import SegmentedToggle from "../ui/SegmentedToggle";
import { PersonLink } from "../people/peopleUtil";
import useIsMobile from "../../hooks/useIsMobile";
import { Face, KindMark, PhaseStrip, Verdict } from "./marks";
import { byTrouble, day, healthOf, oneName, phaseNames, roadOf, useKaizenNames } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

const PAGE = 20;
const STATUSES = ["active", "done", "stopped"];

/** Every project of the status picked, the ones needing help first. A row
 *  opens the project; the search and the status switch are the list's own. */
export default function ProjectList({ rows, status, onStatus, counts, q, onQ, resetKey, onOpen, onClear, filtered, T }) {
  const { text, person } = useKaizenNames();
  const phone = useIsMobile();
  const [sort, setSort] = useState(null);
  const [at, setAt] = useState({ key: resetKey, page: 1 });
  const page = at.key === resetKey ? at.page : 1;
  const onSort = (k) => { setSort((s) => nextSort(s, k)); setAt({ key: resetKey, page: 1 }); };
  const active = status === "active";

  const sorted = useMemo(() => {
    const list = [...rows].sort(byTrouble);
    if (!sort) return list;
    const val = {
      title: (p) => text(p.title), type: (p) => T.type[p.type], leader: (p) => person(p.responsible),
      phase: (p) => p.phase * 1000 + (p.progress ?? 0), deadline: (p) => p.deadline, closed: (p) => p.inactive_since,
      state: (p) => (active ? healthOf[p.health]?.rank ?? 9 : status === "done" ? p.owes.length : p.status),
    }[sort.key];
    const keyed = list.map((p) => [val(p), p]);
    const dir = sort.dir === "asc" ? 1 : -1;
    keyed.sort(([a], [b]) => (a == null ? (b == null ? 0 : 1) : b == null ? -1
      : dir * (typeof a === "number" ? a - b : String(a).localeCompare(String(b)))));
    return keyed.map(([, p]) => p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the namers change with T (the language)
  }, [rows, sort, status, T]);
  const shown = sorted.slice((page - 1) * PAGE, page * PAGE);
  const th = { sort, onSort };
  const phaseOf = (p) => `${p.phase}/${p.phases.length} · ${phaseNames(roadOf(p), T)[p.phase - 1]}`;
  const late = (p) => active && p.reasons.some((r) => r.code === "late");
  const empty = (
    <div className="flex flex-col items-center gap-3 text-sm" style={{ color: "var(--text-3)" }}>
      {filtered ? T.noMatch : T.none}
      {filtered && <Button size="md" variant="secondary" onClick={onClear}>{T.clear}</Button>}
    </div>
  );

  return (
    <div>
      <TableCard title={T.listTitle} fixed minWidth={900} maxHeight="none" mobileMaxHeight="none" mobileUntil="xl"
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
                <button type="button" onClick={() => onOpen(p)} className="press-none flex flex-col w-full h-full text-left px-4 py-3.5 active:bg-[var(--bg-inner)]"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <span className="flex items-start gap-3">
                    <Face who={p.responsible} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{text(p.title)}</span>
                      <span className="mt-0.5 block truncate text-xs" style={{ color: "var(--text-3)" }}>{person(p.responsible) || "—"} · {T.type[p.type]}</span>
                    </span>
                  </span>
                  <span className="mt-auto pt-3 block"><PhaseStrip p={p} label={phaseOf(p)} /></span>
                  <span className="mt-2 flex items-center justify-between gap-3 text-[13px]">
                    <span className="min-w-0"><Verdict p={p} T={T} /></span>
                    <span className="flex-shrink-0 text-xs tabular-nums" style={{ color: late(p) ? "var(--status-bad)" : "var(--text-3)" }}>
                      {active ? phaseOf(p).split(" · ")[0] : day(p.inactive_since)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}>
        <thead>
          <tr>
            <Th label={T.col.project} k="title" {...th} cls="w-[27%]" />
            <Th label={T.col.type} k="type" {...th} cls="w-[150px] hidden 2xl:table-cell" />
            <Th label={T.col.leader} k="leader" {...th} cls="w-[18%]" />
            <Th label={T.col.phases} k="phase" {...th} cls="w-[22%]" />
            <Th label={T.col.state} k="state" {...th} />
            <Th label={active ? T.col.deadline : status === "done" ? T.col.closed : T.col.stopped} k={active ? "deadline" : "closed"} {...th} align="right" cls="w-[104px]" />
          </tr>
        </thead>
        <tbody>
          {!shown.length && <EmptyRow colSpan={6}>{empty}</EmptyRow>}
          {shown.map((p) => (
            <tr key={p.id} onClick={() => onOpen(p)} className="cursor-pointer h-12">
              <td className="px-3 py-2">
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="2xl:hidden flex flex-shrink-0"><KindMark type={p.type} T={T} bare /></span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p); }} title={text(p.title)}
                    className="press-none block min-w-0 truncate text-left text-[13px] font-medium" style={{ color: "var(--text-1)" }}>{text(p.title)}</button>
                </span>
              </td>
              <td className="px-3 py-2 hidden 2xl:table-cell" style={{ color: "var(--text-2)" }}><KindMark type={p.type} T={T} /></td>
              <td className="px-3 py-2">
                {p.responsible ? (
                  <span className="flex items-center gap-2 min-w-0">
                    <Face who={p.responsible} size={24} />
                    <PersonLink name={oneName(p.responsible)} className="block min-w-0 truncate" title={person(p.responsible)}>{person(p.responsible)}</PersonLink>
                  </span>
                ) : "—"}
              </td>
              <td className="px-3 py-2">
                <span className="flex items-center gap-3 min-w-0" title={phaseOf(p)}>
                  <span className="w-[64px] 2xl:w-[96px] flex-shrink-0"><PhaseStrip p={p} label={phaseOf(p)} /></span>
                  <span className="truncate" style={{ color: "var(--text-2)" }}>{phaseNames(roadOf(p), T)[p.phase - 1]}</span>
                </span>
              </td>
              <td className="px-3 py-2"><Verdict p={p} T={T} /></td>
              <td className="px-3 py-2 text-right tabular-nums" style={{ color: late(p) ? "var(--status-bad)" : "var(--text-2)" }}>{day(active ? p.deadline : p.inactive_since)}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      <Pagination page={page} pageCount={Math.ceil(sorted.length / PAGE)} total={sorted.length} pageSize={PAGE}
        onPage={(n) => setAt({ key: resetKey, page: n })} />
      <span className="sr-only" aria-live="polite">{fill(T.projects, { n: rows.length })}</span>
    </div>
  );
}

