import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Unlink, Users } from "lucide-react";
import api from "../../utils/api";
import Button from "../../components/ui/Button";
import TableCard, { EmptyRow, Th } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import StyledSelect from "../../components/ui/StyledSelect";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { SplitBar, SplitLegend } from "../../components/ui/Meter";
import { useToast } from "../../components/ui/Toast";
import { PersonLink } from "../../components/people/peopleUtil";
import { useTranslit } from "../../utils/transliterate";
import { fill } from "./attestText";

/**
 * «Odamlar» on the «Kaizen ilovasi» card (services/kaizen_people.py,
 * docs/kaizen.md): the Kaizen app names a person by name alone, and the
 * platform ties each name to ONE Verifix employee and through them to their
 * profile. Here: how many of the named people are tied to what, and EVERY one
 * who is not fully tied — with a picker that ties by hand the few names the
 * fold cannot settle (a spelling Verifix does not keep, two people under one
 * name). A hand tie is undone on its row.
 */
export const PEOPLE_QK = ["admin-kaizen-app", "people"];
const URL = "/api/admin/kaizen-app/people";
const STATE = {
  unknown: "var(--status-bad)", namesakes: "var(--status-bad)", hand: "var(--text-2)", noProfile: "var(--status-warn)",
};
const DOT = { unknown: "#ef4444", namesakes: "#ef4444", hand: "#94a3b8", noProfile: "#eab308" };

/** What a row says about itself: the fold's answer, or — tied — the profile it lacks. */
const stateOf = (r) => (r.employee_id && r.how !== "hand" ? "noProfile" : r.how);

function Picker({ row, P, busy, onPick }) {
  const { tl, tx } = useTranslit();
  const [q, setQ] = useState("");
  const ready = q.trim().length >= 2;
  const { data: found = [], isFetching } = useQuery({
    queryKey: [...PEOPLE_QK, "search", q.trim()],
    queryFn: () => api.get(`${URL}/search`, { params: { q: q.trim() } }).then((r) => r.data),
    enabled: ready, placeholderData: keepPreviousData,
  });
  const label = (e) => [tl(e.name), e.job && tx(e.job), e.code, e.status === "D" && P.left].filter(Boolean).join(" · ");
  return (
    <StyledSelect value="" onChange={(v) => v && onPick(v)} disabled={busy}
      options={ready ? found.map((e) => ({ value: String(e.employee_id), label: label(e), short: tl(e.name), title: label(e) })) : []}
      placeholder={P.pick} searchable searchPlaceholder={P.search} onQuery={setQ}
      searchEmpty={!ready ? P.type : isFetching ? P.searching : P.notFound}
      ariaLabel={`${P.pick}: ${tl(row.name)}`} triggerClassName="px-2.5 py-1.5 text-xs" className="w-full max-w-[300px]" />
  );
}

export default function KaizenPeople({ T }) {
  const P = T.people;
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const { data, isLoading, isError } = useQuery({ queryKey: PEOPLE_QK, queryFn: () => api.get(URL).then((r) => r.data) });
  const tie = useMutation({
    mutationFn: ({ name, employee_id }) => api.put(`${URL}/tie`, { name, employee_id }).then((r) => r.data),
    onSuccess: (res, { employee_id }) => {
      qc.setQueryData(PEOPLE_QK, res);
      qc.invalidateQueries({ queryKey: ["kaizen-projects"] });   // the page's faces and links follow
      toast(employee_id ? P.tied : P.untied, "success");
    },
    onError: () => toast(P.failed, "error"),
  });

  if (isError) return <EmptyState tone="danger" icon={AlertCircle} title={P.loadErr} message="" showUploadLink={false} />;
  if (isLoading || !data) return <SkeletonBlock className="h-[220px] rounded-2xl" />;

  const parts = [
    { key: "full", label: P.full, value: data.profiles, color: "#22c55e" },
    { key: "vfx", label: P.vfx, value: data.verifix - data.profiles, color: "#eab308" },
    { key: "none", label: P.none, value: data.total - data.verifix, color: "#ef4444" },
  ];
  const where = (r) => Object.entries(r.fields).sort((a, b) => b[1] - a[1]).map(([f, n]) => `${P.field[f] || f} · ${n}`).join(", ");
  const state = (r) => {
    const k = stateOf(r);
    const text = k === "hand" && !r.profile ? `${P.how.hand} · ${P.how.noProfile}` : P.how[k];
    return (
      <span className="inline-flex items-center gap-2 min-w-0" title={text}>
        <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: DOT[k] }} />
        <span className="truncate" style={{ color: STATE[k] }}>{text}</span>
      </span>
    );
  };
  const busy = (r) => tie.isPending && tie.variables?.name === r.name;
  const employee = (r) => {
    if (!r.employee_id) return <Picker row={r} P={P} busy={busy(r)} onPick={(id) => tie.mutate({ name: r.name, employee_id: id })} />;
    const note = [r.job && tx(r.job), r.code, r.status === "D" && P.left].filter(Boolean).join(" · ");
    return (
      <span className="flex items-center gap-2 min-w-0" title={[tl(r.employee), note].filter(Boolean).join(" · ")}>
        <PersonLink employeeId={r.employee_id} className="truncate min-w-0">{tl(r.employee)}</PersonLink>
        {note && <span className="flex-shrink-0 whitespace-nowrap" style={{ color: "var(--text-3)" }}>{note}</span>}
      </span>
    );
  };
  const untie = (r) => r.how === "hand" && (
    <Button size="sm" variant="danger" tint icon={<Unlink size={13} />} loading={busy(r)} disabled={tie.isPending}
      onClick={() => tie.mutate({ name: r.name, employee_id: null })}>{P.untie}</Button>
  );
  const rows = data.rows;

  return (
    <>
      <TableCard icon={Users} title={P.title} fixed minWidth={860} hover={false}
        right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{fill(P.total, { n: data.total })}</span>}
        toolbar={(
          <div className="w-full flex flex-col gap-3">
            <p className="m-0 text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>{P.sub}</p>
            {data.total > 0 && <><SplitBar parts={parts} height={8} label={P.title} /><SplitLegend parts={parts} /></>}
          </div>
        )}
        mobile={!rows.length ? (
          <p className="m-0 px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{data.total ? P.allTied : P.empty}</p>
        ) : (
          <ul className="m-0 p-0 list-none">
            {rows.map((r) => (
              <li key={r.name} className="px-4 py-3 space-y-2 text-[13px]" style={{ borderTop: "1px solid var(--border)" }}>
                <div className="font-medium" style={{ color: "var(--text-1)" }}>{tl(r.name)}</div>
                <div className="text-xs" style={{ color: "var(--text-3)" }}>{where(r)}</div>
                <div className="text-xs">{state(r)}</div>
                <div className="flex items-center justify-between gap-3 min-h-[30px]">
                  <div className="min-w-0 flex-1">{employee(r)}</div>
                  {untie(r)}
                </div>
              </li>
            ))}
          </ul>
        )}>
        <thead>
          <tr>
            <Th label={P.col.name} />
            <Th label={P.col.where} cls="w-[150px]" />
            <Th label={P.col.state} cls="w-[190px]" />
            <Th label={P.col.vfx} cls="w-[340px]" />
            <Th label="" cls="w-[104px]" />
          </tr>
        </thead>
        <tbody>
          {!rows.length && <EmptyRow colSpan={5} className="py-8"><span className="text-sm" style={{ color: "var(--text-3)" }}>{data.total ? P.allTied : P.empty}</span></EmptyRow>}
          {rows.map((r) => (
            <tr key={r.name} className="h-12">
              <td className="px-3 py-2 truncate font-medium" title={tl(r.name)}>{tl(r.name)}</td>
              <td className="px-3 py-2 truncate" style={{ color: "var(--text-2)" }} title={where(r)}>{where(r)}</td>
              <td className="px-3 py-2">{state(r)}</td>
              <td className="px-3 py-2">{employee(r)}</td>
              <td className="px-3 py-2 text-right">{untie(r)}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {toastNode}
    </>
  );
}
