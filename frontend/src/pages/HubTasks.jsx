// «Hub vazifalari» /hub-tasks — the tasks synced with the food-safety Hub
// (page key `hub-tasks`, admin-only until admins grant it; docs/hub-sync.md,
// phase 3). The list; a row opens the task's page (HubTaskDetail.jsx).
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CircleDot, Plus, RotateCw, ShieldCheck, Waypoints } from "lucide-react";
import Layout from "../components/layout/Layout";
import TableCard, { Th, EmptyRow } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { usePersistentState } from "../hooks/usePersistentState";
import api from "../utils/api";
import { useHubTasksText, fill, errText, useFmt } from "./hubTasksText";
import { HubTaskForm, PriorityText, StatusChip, SyncChip } from "./hubTasksShared";

const PAGE_SIZE = 50;
const STATUSES = ["new", "progress", "review", "revision", "done", "rejected"];
const COLS = ["number", "title", "status", "department", "owner", "due", "priority", "sync", "updated"];

export default function HubTasks() {
  const T = useHubTasksText();
  const F = useFmt();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = usePersistentState("hub-tasks.q", "");
  const [view, setView] = usePersistentState("hub-tasks.view", "active");
  const [status, setStatus] = usePersistentState("hub-tasks.status", "");
  const [origin, setOrigin] = usePersistentState("hub-tasks.origin", "");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const listQ = useQuery({
    queryKey: ["hub-tasks"],
    queryFn: () => api.get("/api/hub-tasks").then((r) => r.data),
    // While a change is still on its way to the Hub, its chip is worth refreshing.
    refetchInterval: (query) => (query.state.data?.tasks || []).some((t) => t.sync === "sending") ? 10_000 : false,
  });
  const tasks = listQ.data?.tasks;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (tasks || []).filter((t) => (view === "archive") === t.archived
      && (!status || t.status === status)
      && (!origin || t.origin === origin)
      && (!needle || `${t.number} ${t.title} ${t.owner || ""} ${t.department || ""}`.toLowerCase().includes(needle)));
  }, [tasks, q, view, status, origin]);
  const filterKey = `${q}|${view}|${status}|${origin}`;
  const [pageKey, setPageKey] = useState(filterKey);
  if (pageKey !== filterKey) { setPageKey(filterKey); setPage(1); }
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const at = Math.min(page, pageCount);
  const rows = shown.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE);

  const sections = [
    {
      key: "status", icon: CircleDot, label: T.fStatus, active: !!status, display: status ? T.status[status] : "",
      onClear: () => setStatus(""),
      render: ({ close }) => <PickFilter opts={STATUSES.map((s) => ({ value: s, label: T.status[s] }))}
        value={status} onChange={setStatus} close={close} />,
    },
    {
      key: "origin", icon: Waypoints, label: T.fOrigin, active: !!origin, display: origin ? T.origin[origin] : "",
      onClear: () => setOrigin(""),
      render: ({ close }) => <PickFilter opts={["hub", "partner"].map((o) => ({ value: o, label: T.origin[o] }))}
        value={origin} onChange={setOrigin} close={close} />,
    },
  ];

  const create = useMutation({
    mutationFn: (body) => api.post("/api/hub-tasks", body).then((r) => r.data),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["hub-tasks"] });
      qc.setQueryData(["hub-task", String(d.task.ids.partner)], d);
      setCreating(false);
      nav(`/hub-tasks/${d.task.ids.partner}`);
    },
    onError: (e) => toast.error(errText(T, e)),
  });

  const open = (t) => (e) => {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    nav(`/hub-tasks/${t.id}`);
  };
  const LABEL = { number: T.cNumber, title: T.cTask, status: T.cStatus, department: T.cDepartment, owner: T.cOwner,
    due: T.cDue, priority: T.cPriority, sync: T.cSync, updated: T.cUpdated };
  const cell = (t, k) => {
    switch (k) {
      case "number": return <span className="tabular-nums" style={{ color: "var(--text-3)" }}>{t.number || "—"}</span>;
      case "title": return <span className="font-medium">{t.title}</span>;
      case "status": return <StatusChip T={T} status={t.status} />;
      case "due": return <span className="tabular-nums">{F.due(t.due)}</span>;
      case "priority": return <PriorityText T={T} priority={t.priority} />;
      case "sync": return <SyncChip T={T} sync={t.sync} />;
      case "updated": return <span className="tabular-nums" style={{ color: "var(--text-3)" }}>{F.at(t.updated)}</span>;
      default: return t[k] || "—";
    }
  };
  const nothing = <span className="text-sm" style={{ color: "var(--text-3)" }}>{T.empty}</span>;

  return (
    <Layout title={T.title}>
      {listQ.isError && !listQ.data ? (
        <EmptyState tone="danger" icon={AlertTriangle} title={T.loadFailed} showUploadLink={false}
          action={<Button variant="secondary" onClick={() => listQ.refetch()} icon={<RotateCw size={14} />}>{T.retry}</Button>} />
      ) : (
        <>
          <TableCard
            icon={ShieldCheck}
            title={T.title}
            right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
              {fill(T.count, { n: shown.length })}
            </span>}
            maxHeight="72vh"
            toolbar={<>
              <SearchInput value={q} onChange={setQ} placeholder={T.search} className="w-full sm:w-72" />
              <SegmentedToggle value={view} onChange={setView}
                options={[["active", T.active], ["archive", T.archive]]} />
              <FilterPanel sections={sections} />
              <Button size="lg" className="ml-auto" onClick={() => setCreating(true)} icon={<Plus size={15} />}>
                {T.newTask}
              </Button>
            </>}
            mobile={(
              <div>
                {listQ.isPending && Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="h-3 w-1/2 mt-2" />
                  </div>
                ))}
                {rows.map((t, i) => (
                  <button key={t.id} type="button" onClick={open(t)} className="block w-full text-left px-4 py-3"
                    style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <span className="flex justify-between gap-3 text-sm font-semibold">
                      <span className="truncate min-w-0">{t.title}</span>
                      <SyncChip T={T} sync={t.sync} iconOnly />
                    </span>
                    <span className="flex justify-between gap-3 text-xs mt-1" style={{ color: "var(--text-3)" }}>
                      <span className="truncate min-w-0">{t.number} · {t.owner || "—"} · {F.due(t.due)}</span>
                      <StatusChip T={T} status={t.status} />
                    </span>
                  </button>
                ))}
                {!listQ.isPending && !rows.length && <div className="px-4 py-6 text-center">{nothing}</div>}
              </div>
            )}
          >
            <thead>
              <tr>{COLS.map((k) => <Th key={k} label={LABEL[k]} />)}</tr>
            </thead>
            <tbody>
              {listQ.isPending && Array.from({ length: 10 }).map((_, i) => (
                <tr key={i}>{COLS.map((k) => <td key={k} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>)}</tr>
              ))}
              {rows.map((t) => (
                <tr key={t.id} tabIndex={0} role="button" onClick={open(t)} onKeyDown={open(t)}
                  className="cursor-pointer outline-none focus-visible:bg-[var(--bg-inner)]">
                  {COLS.map((k) => (
                    <td key={k} className={`px-3 py-2.5 whitespace-nowrap ${k === "title" ? "max-w-[360px] truncate" : ""}`}
                      title={k === "title" ? t.title : undefined}>
                      {cell(t, k)}
                    </td>
                  ))}
                </tr>
              ))}
              {!listQ.isPending && !rows.length && <EmptyRow colSpan={COLS.length} className="py-6">{nothing}</EmptyRow>}
            </tbody>
          </TableCard>
          <div className="mt-3">
            <Pagination page={at} pageCount={pageCount} total={shown.length} pageSize={PAGE_SIZE} onPage={setPage} />
          </div>
        </>
      )}

      {creating && (
        <HubTaskForm T={T} task={null} onClose={() => setCreating(false)}
          onSave={(body) => create.mutate(body)} saving={create.isPending} />
      )}
      {toast.node}
    </Layout>
  );
}
