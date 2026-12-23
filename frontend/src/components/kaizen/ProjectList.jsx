import { useMemo, useState } from "react";
import TableCard, { EmptyRow, Th, nextSort } from "../ui/DataTable";
import Pagination from "../ui/Pagination";
import Button from "../ui/Button";
import { PersonLink } from "../people/peopleUtil";
import { PhaseTrack, StateLine, TypeMark } from "./marks";
import { day, healthOf, oneName, phaseNames, roadOf, useKaizenNames } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

const PAGE = 20;

const lateDays = (p) => p.reasons.find((r) => r.code === "late")?.days ?? 0;
// Worst first: the verdict, then the days late; closed ones by their last day.
const byTrouble = (a, b) => (healthOf[a.health]?.rank ?? 9) - (healthOf[b.health]?.rank ?? 9)
  || lateDays(b) - lateDays(a) || b.reasons.length - a.reasons.length
  || String(b.inactive_since || "").localeCompare(String(a.inactive_since || ""));

/** The projects of the view, worst first. A row opens the project. */
export default function ProjectList({ rows, view, resetKey, onOpen, onClear, filtered, T }) {
  const { text, person } = useKaizenNames();
  const [sort, setSort] = useState(null);
  const [at, setAt] = useState({ key: resetKey, page: 1 });
  const page = at.key === resetKey ? at.page : 1;
  const onSort = (k) => { setSort((s) => nextSort(s, k)); setAt({ key: resetKey, page: 1 }); };
  const active = view === "active";

  const sorted = useMemo(() => {
    const list = [...rows].sort(byTrouble);
    if (!sort) return list;
    const val = {
      title: (p) => text(p.title), type: (p) => T.type[p.type], leader: (p) => person(p.responsible),
      phase: (p) => p.phase * 1000 + p.progress, deadline: (p) => p.deadline, closed: (p) => p.inactive_since,
      state: (p) => (active ? healthOf[p.health]?.rank ?? 9 : view === "done" ? p.owes.length : p.status),
    }[sort.key];
    const keyed = list.map((p) => [val(p), p]);
    const dir = sort.dir === "asc" ? 1 : -1;
    keyed.sort(([a], [b]) => (a == null ? (b == null ? 0 : 1) : b == null ? -1
      : dir * (typeof a === "number" ? a - b : String(a).localeCompare(String(b)))));
    return keyed.map(([, p]) => p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the namers change with T (the language)
  }, [rows, sort, view, T]);
  const shown = sorted.slice((page - 1) * PAGE, page * PAGE);
  const th = { sort, onSort };
  const empty = (
    <div className="flex flex-col items-center gap-3 text-sm" style={{ color: "var(--text-3)" }}>
      {filtered ? T.noMatch : T.none}
      {filtered && <Button size="md" variant="secondary" onClick={onClear}>{T.clear}</Button>}
    </div>
  );

  return (
    <div>
      <TableCard title={T.listTitle} fixed minWidth={680} maxHeight="none" mobileMaxHeight="none" mobileUntil="lg"
        right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{rows.length}</span>}
        mobile={!shown.length ? <div className="py-10">{empty}</div> : (
          <ul>
            {shown.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onOpen(p)} className="press-none w-full text-left px-4 py-3.5 active:bg-[var(--bg-inner)]"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <span className="block text-sm font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{text(p.title)}</span>
                  <span className="mt-1.5 flex text-[13px]"><StateLine p={p} T={T} /></span>
                  <span className="block mt-2.5"><PhaseTrack p={p} T={T} bare /></span>
                  <span className="mt-2 flex items-center justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                    <span className="truncate" style={{ color: "var(--text-2)" }}>{person(p.responsible) || "—"}</span>
                    <span className="flex-shrink-0">{p.phase}. {phaseNames(roadOf(p), T)[p.phase - 1]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}>
        <thead>
          <tr>
            <Th label={T.col.project} k="title" {...th} cls="w-[27%]" />
            <Th label={T.col.type} k="type" {...th} cls="w-[13%] hidden xl:table-cell" />
            <Th label={T.col.leader} k="leader" {...th} cls="w-[15%]" />
            <Th label={T.col.phases} k="phase" {...th} cls="w-[12%]" />
            <Th label={T.col.state} k="state" {...th} />
            <Th label={active ? T.col.deadline : view === "done" ? T.col.closed : T.col.stopped} k={active ? "deadline" : "closed"} {...th} align="right" cls="w-[110px]" />
          </tr>
        </thead>
        <tbody>
          {!shown.length && <EmptyRow colSpan={6}>{empty}</EmptyRow>}
          {shown.map((p) => (
            <tr key={p.id} onClick={() => onOpen(p)} className="cursor-pointer h-11">
              <td className="px-3 py-2">
                <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p); }} title={text(p.title)}
                  className="press-none block w-full truncate text-left text-[13px] font-medium" style={{ color: "var(--text-1)" }}>{text(p.title)}</button>
              </td>
              <td className="px-3 py-2 hidden xl:table-cell" style={{ color: "var(--text-2)" }}><TypeMark type={p.type} T={T} /></td>
              <td className="px-3 py-2">
                {p.responsible ? (
                  <PersonLink name={oneName(p.responsible)} className="block max-w-full truncate" title={person(p.responsible)}>{person(p.responsible)}</PersonLink>
                ) : "—"}
              </td>
              <td className="px-3 py-2"><PhaseTrack p={p} T={T} /></td>
              <td className="px-3 py-2"><StateLine p={p} T={T} /></td>
              <td className="px-3 py-2 text-right tabular-nums"
                style={{ color: active && p.reasons.some((r) => r.code === "late") ? "var(--status-bad)" : "var(--text-2)" }}>{day(active ? p.deadline : p.inactive_since)}</td>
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
