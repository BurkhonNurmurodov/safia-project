// «Hub vazifalari» /hub-tasks — the tasks synced with the food-safety Hub
// (page key `hub-tasks`, admin-only until admins grant it; docs/hub-sync.md,
// phase 3). Due first (2026-12-10): a strip of the open tasks by due date and
// of every task by status — each part a filter — over the list, which is
// sorted by due date; a row opens the task's page (HubTaskDetail.jsx).
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, CalendarClock, CircleDot, Plus, RotateCw, UserRound, Waypoints } from "lucide-react";
import Layout from "../components/layout/Layout";
import TableCard, { Th, EmptyRow, nextSort } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";
import { SplitBar, SplitLegend } from "../components/ui/Meter";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { usePersistentState } from "../hooks/usePersistentState";
import api from "../utils/api";
import {
  useHubTasksText, errText, useFmt, STATUS_COLOR, DUE_BUCKETS, DUE_COLOR, DUE_INK, dueBucket, tashkentToday, threadKinds, threadChangeNote,
} from "./hubTasksText";
import CommentsModal, { CommentsButton } from "../components/ui/CommentsModal";
import { CountryTag, HubTaskForm, PriorityFlag, StatusChip, SyncChip } from "./hubTasksShared";

const PAGE_SIZE = 200;
const STATUSES = ["new", "progress", "review", "revision", "done", "rejected"];
const STATUS_ORDER = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
// [column, its width] — the table is fixed, so the task takes what is left.
// Cards below lg; the owner and the co-owners only from xl (the filter and the
// search cover them between), so the task stays the widest column beside the
// pinned sidebar.
const COLS = [["number", "w-[140px]"], ["title", ""], ["comments", "w-[112px]"], ["status", "w-[140px]"],
  ["owner", "w-[15%]"], ["coowners", "w-[16%]"], ["due", "w-[132px]"]];
const XL_ONLY = new Set(["owner", "coowners"]);
const colCls = (k) => (XL_ONLY.has(k) ? "hidden xl:table-cell" : "");
const coowners = (t) => (t.coowners || []).join(", ");
const SORT_KEY = {
  number: (t) => t.number, title: (t) => t.title, status: (t) => STATUS_ORDER[t.status], owner: (t) => t.owner,
  coowners, due: (t) => t.due,
  // The first click brings the new ones up, then the longest threads.
  comments: (t) => (t.comments ? -(t.new_comments * 1e5 + t.comments) : null),
};
// The sort taken off by a third header click. Kept as a value, not null: null
// would drop the stored pick and the page would reopen sorted by due.
const UNSORTED = { key: null, dir: null };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const blank = (v) => v == null || v === "";
const names = (xs) => [...new Set(xs.filter(Boolean))].sort(collator.compare).map((n) => ({ value: n, label: n }));

function Facet({ title, parts, picked, onPick, lg = false, className = "" }) {
  return (
    <div className={`min-w-0 ${className}`} style={{ borderColor: "var(--border)" }}>
      <h2 className="text-xs font-semibold uppercase tracking-wider mb-2.5" style={{ color: "var(--text-3)" }}>{title}</h2>
      <SplitBar parts={parts} height={8} />
      <SplitLegend parts={parts} size={lg ? "lg" : "sm"} onPick={onPick} picked={picked} className={lg ? "mt-3" : "mt-2.5"} />
    </div>
  );
}

export default function HubTasks() {
  const T = useHubTasksText();
  const F = useFmt();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = usePersistentState("hub-tasks.q", "");
  const [view, setView] = usePersistentState("hub-tasks.view", "active");
  const [status, setStatus] = usePersistentState("hub-tasks.status", "");
  const [due, setDue] = usePersistentState("hub-tasks.due", "");
  const [owner, setOwner] = usePersistentState("hub-tasks.owner", "");
  const [dept, setDept] = usePersistentState("hub-tasks.department", "");
  const [origin, setOrigin] = usePersistentState("hub-tasks.origin", "");
  const [sort, setSort] = usePersistentState("hub-tasks.sort", { key: "due", dir: "asc" });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [thread, setThread] = useState(null);   // the task whose comments are open

  const listQ = useQuery({
    queryKey: ["hub-tasks"],
    queryFn: () => api.get("/api/hub-tasks").then((r) => r.data),
    // While a change is still on its way to the Hub, its mark is worth refreshing;
    // otherwise once a minute, so a new comment shows on a list left open.
    refetchInterval: (query) => (query.state.data?.tasks || []).some((t) => t.sync === "sending") ? 10_000 : 60_000,
    refetchOnMount: "always",   // back from a task: its comments are read now
  });
  const tasks = listQ.data?.tasks;
  const pending = listQ.isPending;
  const today = tashkentToday();

  // Every filter but status and due. Those two are counted across each other,
  // so the strip's parts say what picking them would leave.
  const inView = useMemo(() => (tasks || []).filter((t) => (view === "archive") === t.archived), [tasks, view]);
  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inView.filter((t) => (!owner || t.owner === owner) && (!dept || t.department === dept)
      && (!origin || t.origin === origin)
      && (!needle || `${t.number} ${t.hub_number || ""} ${t.title} ${t.owner || ""} ${coowners(t)} ${t.department || ""}`.toLowerCase().includes(needle)));
  }, [inView, q, owner, dept, origin]);
  const bucketOf = useMemo(() => new Map(base.map((t) => [t.id, dueBucket(t, today)])), [base, today]);
  const okStatus = (t) => !status || t.status === status;
  const okDue = (t) => !due || bucketOf.get(t.id) === due;

  const dueParts = DUE_BUCKETS.map((k) => {
    const n = base.filter((t) => okStatus(t) && bucketOf.get(t.id) === k).length;
    return { key: k, label: T.dueB[k], color: DUE_COLOR[k], value: n, text: pending ? "—" : undefined, ink: n ? DUE_INK[k] : undefined };
  });
  const statusParts = STATUSES.map((s) => ({
    key: s, label: T.status[s], color: STATUS_COLOR[s],
    value: base.filter((t) => okDue(t) && t.status === s).length, text: pending ? "—" : undefined,
  }));

  // Sort keys read once per row; a blank sorts last either way, ties newest
  // first; by due, a closed task follows every open one. Unsorted (a header's
  // third click) is the register's own order — newest first, as it is sent.
  const keyOf = SORT_KEY[sort?.key];
  const byDue = sort?.key === "due";
  const sign = sort?.dir === "desc" ? -1 : 1;
  const shown = base.filter((t) => okStatus(t) && okDue(t))
    .map((t) => [byDue && bucketOf.get(t.id) === null ? 1 : 0, keyOf ? keyOf(t) : null, t])
    .sort(([ra, a, x], [rb, b, y]) => ra - rb || (blank(a) ? (blank(b) ? 0 : 1) : blank(b) ? -1
      : sign * (typeof a === "number" ? a - b : collator.compare(a, b))) || y.id - x.id)
    .map(([, , t]) => t);
  const onSort = (k) => setSort((s) => nextSort(s, k) ?? UNSORTED);

  const filterKey = `${q}|${view}|${status}|${due}|${owner}|${dept}|${origin}|${sort?.key}|${sort?.dir}`;
  const [pageKey, setPageKey] = useState(filterKey);
  if (pageKey !== filterKey) { setPageKey(filterKey); setPage(1); }
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const at = Math.min(page, pageCount);
  const rows = shown.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE);

  const pick = (key, icon, label, value, set, opts, searchable = false) => ({
    key, icon, label, active: !!value, display: value ? (opts.find((o) => o.value === value)?.label ?? value) : "",
    onClear: () => set(""),
    render: ({ close }) => <PickFilter opts={opts} value={value} onChange={set} close={close} searchable={searchable} />,
  });
  const sections = [
    pick("status", CircleDot, T.fStatus, status, setStatus, STATUSES.map((s) => ({ value: s, label: T.status[s] }))),
    pick("due", CalendarClock, T.cDue, due, setDue, DUE_BUCKETS.map((k) => ({ value: k, label: T.dueB[k] }))),
    pick("owner", UserRound, T.cOwner, owner, setOwner, names(inView.map((t) => t.owner)), true),
    pick("department", Building2, T.cDepartment, dept, setDept, names(inView.map((t) => t.department)), true),
    pick("origin", Waypoints, T.fOrigin, origin, setOrigin, ["hub", "partner"].map((o) => ({ value: o, label: T.origin[o] }))),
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
    // A key pressed on the row's own comments button is that button's.
    if (e.type === "keydown" && (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " "))) return;
    e.preventDefault();
    nav(`/hub-tasks/${t.id}`);
  };
  const LABEL = { number: T.cNumber, title: T.cTask, status: T.cStatus, owner: T.cOwner, coowners: T.fCoowners, due: T.cDue, comments: T.cComments };
  // A synced task carries no mark: only one still on its way, refused or gone.
  const syncMark = (t) => (t.sync === "synced" ? null : <SyncChip T={T} sync={t.sync} iconOnly />);
  const dueText = (t) => {
    const b = bucketOf.get(t.id);
    return (
      <span className="tabular-nums whitespace-nowrap" title={t.due ? F.due(t.due) : undefined}
        style={{ color: DUE_INK[b] ?? (t.due && b !== null ? undefined : "var(--text-3)") }}>
        {F.dueSay(t.due, b !== null, today)}
      </span>
    );
  };
  const title = (t, cls) => (
    <span className={`flex items-center gap-1.5 min-w-0 ${cls}`}>
      <PriorityFlag T={T} priority={t.priority} />
      <CountryTag T={T} country={t.country} />
      <span className="truncate">{t.title}</span>
    </span>
  );
  const cell = (t, k) => {
    switch (k) {
      // The Hub mark leads the number — no column of its own, which stood empty while all was synced.
      case "number": return (
        <span className="flex items-center gap-1.5 min-w-0">
          {syncMark(t)}<span className="truncate tabular-nums" style={{ color: "var(--text-3)" }}>{t.number || "—"}</span>
        </span>
      );
      case "title": return title(t, "font-medium");
      case "status": return <StatusChip T={T} status={t.status} />;
      case "due": return dueText(t);
      case "comments": return <CommentsButton count={t.comments} unread={t.new_comments} label={T.cComments} onClick={() => setThread(t)} />;
      case "coowners": return coowners(t) || "—";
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
          {/* Below md the strip is the due horizon alone: the status split took a
              phone's first screen, and «Holat» stays in the Filters sheet. */}
          <section className="@container rounded-2xl mb-3 px-4 py-4 sm:px-5"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <div className="grid gap-5 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @3xl:gap-x-6">
              <Facet lg title={T.dueTitle} parts={dueParts} picked={due} onPick={(k) => setDue((d) => (d === k ? "" : k))} />
              <Facet title={T.fStatus} parts={statusParts} picked={status} onPick={(k) => setStatus((s) => (s === k ? "" : k))}
                className="hidden md:block @3xl:border-l @3xl:pl-6" />
            </div>
          </section>
          <TableCard
            fixed
            pageScroll
            mobileUntil="lg"
            mobileMaxHeight="none"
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
                {pending && Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="h-3 w-1/2 mt-2" />
                  </div>
                ))}
                {rows.map((t, i) => (
                  <button key={t.id} type="button" onClick={open(t)} className="block w-full text-left px-4 py-3"
                    style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <span className="flex items-center gap-2 text-sm">
                      {syncMark(t)}
                      {title(t, "flex-1 font-semibold")}
                      <span className="flex-shrink-0 text-xs" style={{ color: "var(--text-2)" }}><StatusChip T={T} status={t.status} /></span>
                    </span>
                    <span className="flex items-center justify-between gap-3 text-xs mt-1 min-h-[26px]" style={{ color: "var(--text-3)" }}>
                      <span className="truncate min-w-0">{t.number} · {t.owner || "—"}</span>
                      <span className="flex items-center gap-2 flex-shrink-0">
                        {t.comments > 0 && <CommentsButton count={t.comments} unread={t.new_comments} label={T.cComments} />}
                        {dueText(t)}
                      </span>
                    </span>
                  </button>
                ))}
                {!pending && !rows.length && <div className="px-4 py-6 text-center">{nothing}</div>}
              </div>
            )}
          >
            <thead>
              <tr>{COLS.map(([k, w]) => (
                <Th key={k} label={LABEL[k]} cls={`${w} ${colCls(k)}`} k={k} sort={sort} onSort={onSort} />
              ))}</tr>
            </thead>
            <tbody>
              {pending && Array.from({ length: 10 }).map((_, i) => (
                <tr key={i}>{COLS.map(([k]) => <td key={k} className={`px-3 py-2.5 ${colCls(k)}`}><SkeletonBlock className="h-4 w-full" /></td>)}</tr>
              ))}
              {rows.map((t) => (
                <tr key={t.id} tabIndex={0} role="button" onClick={open(t)} onKeyDown={open(t)}
                  className="cursor-pointer outline-none focus-visible:bg-[var(--bg-inner)]">
                  {COLS.map(([k]) => (
                    <td key={k} className={`px-3 truncate ${k === "comments" ? "py-1.5" : "py-2.5"} ${colCls(k)}`}
                      title={k === "title" ? t.title : k === "number" ? t.hub_number || undefined : k === "owner" ? t.owner || undefined
                        : k === "coowners" ? (t.coowners || []).join("\n") || undefined : undefined}>
                      {cell(t, k)}
                    </td>
                  ))}
                </tr>
              ))}
              {!pending && !rows.length && <EmptyRow colSpan={COLS.length} className="py-6">{nothing}</EmptyRow>}
            </tbody>
          </TableCard>
          <div className="mt-3">
            <Pagination page={at} pageCount={pageCount} total={shown.length} pageSize={PAGE_SIZE} onPage={setPage} />
          </div>
        </>
      )}

      {thread && (
        <CommentsModal endpoint={`/api/hub-tasks/${thread.id}/comments`} queryKey={["hub-task-comments", String(thread.id)]}
          refreshKeys={[["hub-tasks"], ["hub-task", String(thread.id)]]} kinds={threadKinds(T)}
          changeNote={threadChangeNote(T)} pollMs={60_000}
          title={T.cComments} subtitle={`${thread.number} · ${thread.title}`}
          canComment={thread.sync !== "deleted_in_hub" && thread.sync !== "gone_in_hub"}
          onClose={() => { setThread(null); qc.invalidateQueries({ queryKey: ["hub-tasks"] }); }} />
      )}
      {creating && (
        <HubTaskForm T={T} task={null} takesCountry={listQ.data?.takes_country} onClose={() => setCreating(false)}
          onSave={(body) => create.mutate(body)} saving={create.isPending} />
      )}
      {toast.node}
    </Layout>
  );
}
