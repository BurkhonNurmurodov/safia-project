// «Uskunalar» · «Tarix» (2026-12-21) — the register's own history, the view
// beside «Ro'yxat» on /equipment. Read from the action register by
// `GET /api/admin/equipment/history` (routers/equipment.py): every
// «equipment.created / updated / deleted» row, whoever wrote it — this page,
// «Uskunalar tozaligi»'s round times, the one-shot fills. Filtered and paged on
// the server, newest first. Each row is one line; «what changed» reads
// `field: old → new` under the register's OWN column labels, a picked person
// by their name (the server's `names`), and a tap opens the whole list. A
// machine picked from a row's ⋮ «Tarix» (`?m=`) narrows the view and stands as
// a chip; a deleted machine keeps its history by the name the rows kept.
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { History, Hammer, Plus, Pencil, Trash2, Tag, AlertTriangle, RotateCw } from "lucide-react";
import TableCard, { Th } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import SearchInput from "../components/ui/SearchInput";
import DateRangePicker, { ALL_TIME_FROM } from "../components/ui/DateRangePicker";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import api from "../utils/api";
import { fill } from "./equipmentText";

const PAGE_SIZE = 50;
const NUM = new Intl.NumberFormat("ru-RU");
const WHEN = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const todayTk = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
const KINDS = ["created", "updated", "deleted"];
const KIND_ICON = { created: Plus, updated: Pencil, deleted: Trash2 };
const KIND_LABEL = { created: "hCreated", updated: "hUpdated", deleted: "hDeleted" };
// A stored field → the register table's own column label (the T key).
const FIELD_LABEL = {
  name_real: "colReal", name_doc: "colDoc", serial: "colSerial", status: "colStatus", inv_code: "colInv",
  department: "colDept", brigadir: "colBrig", leader: "colLeader", cell_code: "colCell",
  responsible: "colResp1", responsible_id: "colResp1", responsible2: "colResp2", responsible2_id: "colResp2",
  times1: "hTimes1", times2: "hTimes2",
};
const PERSON = new Set(["responsible", "responsible2", "brigadir", "leader"]);
const IDS = { responsible_id: "responsible", responsible2_id: "responsible2" };

// The row's changes as the reader reads them: a person's id beside their name
// is said once (by the name); an id alone is said by the directory's name.
function readChanges(changes, names, T, tl, tx) {
  const fields = new Set(changes.map((c) => c.f));
  const val = (f, v) => {
    if (v == null || String(v).trim() === "") return "—";
    if (IDS[f]) return names?.[v] ? tl(names[v]) : `#${v}`;
    if (f === "status") return String(v).toUpperCase();
    if (PERSON.has(f)) return tl(String(v));
    return tx(String(v));
  };
  return changes
    .filter((c) => !(IDS[c.f] && fields.has(IDS[c.f])))
    .map((c) => ({ label: T[FIELD_LABEL[c.f]] || c.f, old: val(c.f, c.old), new: val(c.f, c.new) }));
}

export default function EquipmentHistory({ T, machine, onMachine }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const [from, setFrom] = useState(ALL_TIME_FROM);
  const [to, setTo] = useState(todayTk());
  const [q, setQ] = useState("");
  const [qSent, setQSent] = useState("");   // the search, sent once typing pauses
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);   // the row whose changes are opened

  useEffect(() => { const id = setTimeout(() => setQSent(q.trim()), 300); return () => clearTimeout(id); }, [q]);
  // any filter change goes back to page 1 (keyed on the VALUES)
  useEffect(() => { setPage(1); }, [from, to, qSent, kind, machine]);

  const histQ = useQuery({
    queryKey: ["equipment-history", from, to, qSent, kind, machine, page],
    queryFn: () => api.get("/api/admin/equipment/history", {
      params: { date_from: from || undefined, date_to: to || undefined, q: qSent || undefined,
        kind: kind || undefined, eid: machine || undefined, page, size: PAGE_SIZE },
    }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const data = histQ.data;
  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, read: readChanges(r.changes, data?.names, T, tl, tx) })), [data, T, tl, tx]);
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const mName = data?.machine ? tx(data.machine.name) : machine ? `#${machine}` : "";

  // a job (the one-shot fills) writes the actor "system" — said in the reader's words, no avatar
  const isSystem = (r) => !r.actor || r.actor === "system" || r.actor_role === "system";
  const roleOf = (r) => { if (isSystem(r)) return ""; const k = `roles.${r.actor_role}`; const s = r.actor_role ? t(k) : ""; return s && s !== k ? s : ""; };
  const who = (r) => (isSystem(r) ? T.hSystem : tl(r.actor));
  const machineOf = (r) => tx(r.machine_now || r.machine || (r.machine_id ? `#${r.machine_id}` : "—"));
  const summary = (r) => (r.kind === "updated"
    ? r.read.map((c) => `${c.label}: ${c.old} → ${c.new}`).join("; ") || "—"
    : T[KIND_LABEL[r.kind]]);

  const sections = [
    {
      key: "kind", icon: Tag, label: T.hKind, active: !!kind, display: kind ? T[KIND_LABEL[kind]] : "",
      onClear: () => setKind(""),
      render: ({ close }) => <PickFilter opts={[{ value: "", label: T.hAllKinds }, ...KINDS.map((k) => ({ value: k, label: T[KIND_LABEL[k]] }))]}
        value={kind} onChange={setKind} close={close} />,
    },
    machine && {
      key: "machine", icon: Hammer, label: T.hMachine, active: true, display: mName,
      onClear: () => onMachine(null),
      render: ({ close }) => <PickFilter opts={[{ value: "", label: T.hAllMachines }, { value: String(machine), label: mName }]}
        value={String(machine)} onChange={(v) => onMachine(v ? Number(v) : null)} close={close} />,
    },
  ].filter(Boolean);
  const filtered = !!qSent || !!kind || !!machine || from !== ALL_TIME_FROM || to !== todayTk();
  const clearAll = () => { setQ(""); setKind(""); onMachine(null); setFrom(ALL_TIME_FROM); setTo(todayTk()); };

  const KindChip = ({ k }) => {
    const Icon = KIND_ICON[k] || Pencil;
    return (
      <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap"
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
        <Icon size={12} />{T[KIND_LABEL[k]]}
      </span>
    );
  };
  const Who = ({ r, size = 24 }) => (
    <span className="inline-flex items-center gap-2 min-w-0">
      {!isSystem(r) && <ProfileAvatar name={tl(r.actor)} colorKey={r.actor} profileKey={r.actor_key || undefined} size={size} />}
      <span className="truncate">{who(r)}</span>
      {roleOf(r) && <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>{roleOf(r)}</span>}
    </span>
  );
  const Machine = ({ r }) => (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span className="truncate" title={machineOf(r)}>{machineOf(r)}</span>
      {r.inv && <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{r.inv}</span>}
      {!r.exists && <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>· {T.hGone}</span>}
    </span>
  );

  const nCols = 5;
  let tbody;
  if (histQ.isPending) {
    tbody = Array.from({ length: 8 }).map((_, i) => (
      <tr key={i}>{Array.from({ length: nCols }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-24" /></td>)}</tr>
    ));
  } else if (!rows.length) {
    tbody = <tr><td colSpan={nCols} className="px-3 py-8 text-center" style={{ color: "var(--text-3)" }}>
      {filtered ? <span className="inline-flex items-center gap-2">{T.none}
        <button type="button" className="underline" style={{ color: "var(--brand-text)" }} onClick={clearAll}>{T.clearAll}</button>
      </span> : T.hEmpty}
    </td></tr>;
  } else {
    tbody = rows.map((r) => (
      <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r)} tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter") setOpen(r); }}>
        <td className="px-3 py-2 tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}>{r.at ? WHEN.format(new Date(r.at)) : "—"}</td>
        <td className="px-3 py-2"><span className="block" style={{ maxWidth: 260 }}><Who r={r} /></span></td>
        <td className="px-3 py-2"><span className="block" style={{ maxWidth: 260 }}><Machine r={r} /></span></td>
        <td className="px-3 py-2"><KindChip k={r.kind} /></td>
        <td className="px-3 py-2"><span className="block truncate" style={{ maxWidth: 420 }} title={summary(r)}>{summary(r)}</span></td>
      </tr>
    ));
  }

  const mobile = (
    <>
      {histQ.isPending && Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <SkeletonBlock className="h-4 w-1/2" /><SkeletonBlock className="h-3 w-full" />
        </div>
      ))}
      {!histQ.isPending && !rows.length && (
        <div className="px-3 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{filtered ? T.none : T.hEmpty}</div>
      )}
      {!histQ.isPending && rows.map((r) => (
        <button key={r.id} type="button" onClick={() => setOpen(r)} className="w-full text-left rounded-xl p-3 space-y-1.5"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium min-w-0"><Machine r={r} /></span>
            <KindChip k={r.kind} />
          </div>
          <div className="text-xs truncate" style={{ color: "var(--text-2)" }}>{summary(r)}</div>
          <div className="flex items-center justify-between gap-2 text-xs" style={{ color: "var(--text-3)" }}>
            <span className="min-w-0"><Who r={r} size={20} /></span>
            <span className="tabular-nums whitespace-nowrap">{r.at ? WHEN.format(new Date(r.at)) : ""}</span>
          </div>
        </button>
      ))}
    </>
  );

  if (histQ.isError && !data) {
    return <EmptyState tone="danger" icon={AlertTriangle} title={T.errTitle} message={T.errMsg} showUploadLink={false}
      action={<Button variant="secondary" onClick={() => histQ.refetch()} icon={<RotateCw size={14} />}>{T.retry}</Button>} />;
  }

  return (
    <>
      <TableCard
        icon={History}
        title={T.hTitle}
        headSize="lg"
        subtitle={T.hSub}
        right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
          {fill(T.hRowsN, { n: NUM.format(total) })}
        </span>}
        maxHeight="68vh"
        mobile={mobile}
        toolbar={<>
          <DateRangePicker dateFrom={from} dateTo={to} setDateFrom={setFrom} setDateTo={setTo} max={todayTk()}
            compactLabel triggerClassName="px-3 py-2 text-sm" />
          <SearchInput value={q} onChange={setQ} placeholder={T.hSearch} clearLabel={T.clear} className="w-full sm:w-72" />
          <FilterPanel sections={sections} />
        </>}
      >
        <thead>
          <tr>
            <Th label={T.hWhen} />
            <Th label={T.hWho} />
            <Th label={T.hMachine} />
            <Th label={T.hKind} />
            <Th label={T.hWhat} />
          </tr>
        </thead>
        <tbody>{tbody}</tbody>
      </TableCard>
      <Pagination page={Math.min(page, pageCount)} pageCount={pageCount} total={total} pageSize={PAGE_SIZE} onPage={setPage} />

      {open && (
        <Modal onClose={() => setOpen(null)} title={machineOf(open)}
          subtitle={`${T[KIND_LABEL[open.kind]]} · ${open.at ? WHEN.format(new Date(open.at)) : ""}`}
          icon={<History size={18} />} maxWidth="max-w-xl"
          footer={<>
            {open.machine_id && open.machine_id !== machine && (
              <Button variant="secondary" onClick={() => { onMachine(open.machine_id); setOpen(null); }}>{T.hOnlyThis}</Button>
            )}
            <Button onClick={() => setOpen(null)}>{T.hClose}</Button>
          </>}
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2"><Who r={open} size={28} /></div>
            {open.reason && <div style={{ color: "var(--text-2)" }}>{tx(open.reason)}</div>}
            {open.kind === "updated" && open.read.length > 0 ? (
              <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                {open.read.map((c, i) => (
                  <div key={i} className="px-3 py-2 space-y-0.5" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <div className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{c.label}</div>
                    <div className="break-words">
                      <span style={{ color: "var(--text-3)", textDecoration: c.old !== "—" ? "line-through" : undefined }}>{c.old}</span>
                      <span className="mx-1.5" style={{ color: "var(--text-3)" }}>→</span>
                      <span className="font-medium">{c.new}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ color: "var(--text-2)" }}>{open.kind === "updated" ? "—" : T[KIND_LABEL[open.kind] + "Msg"]}</div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
