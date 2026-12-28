// «Uskunalar» — the «Tarix» tab of a machine's window (2026-12-28): what was
// changed on THIS machine, newest first, read from the page's own history
// endpoint narrowed by `eid` (`GET /api/admin/equipment/history`, nothing new
// on the server). One machine has few entries, so each shows every change in
// full — `field: old → new` under the register's column labels — where the
// page's «Tarix» view cuts them to one line of a table.
//
// It is a record: nothing here is edited. It is read again every time the tab
// opens — the action register is written through a queue, so a change saved a
// moment ago may land a beat after its save.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, History, Pencil, RotateCw } from "lucide-react";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import Pagination from "../components/ui/Pagination";
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import api from "../utils/api";
import { fill } from "./equipmentText";
import { KIND_ICON, KIND_LABEL, WHEN, isSystem, readChanges, roleOf } from "./equipmentHistoryRead";

const PAGE_SIZE = 50;
const NUM = new Intl.NumberFormat("ru-RU");
const muted = { color: "var(--text-3)" };

export default function EquipmentMachineHistory({ id, T }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  // the page is this machine's: stepping to another one starts at its newest
  const [pageAt, setPageAt] = useState({ of: id, v: 1 });
  const page = pageAt.of === id ? pageAt.v : 1;

  const histQ = useQuery({
    queryKey: ["equipment-history", "machine", id, page],
    queryFn: () => api.get("/api/admin/equipment/history", { params: { eid: id, page, size: PAGE_SIZE } }).then((r) => r.data),
    // another PAGE of the same machine keeps the list standing; another machine
    // never shows the last one's history as its own
    placeholderData: (prev, prevQ) => (prevQ?.queryKey?.[2] === id ? prev : undefined),
    staleTime: 0,
  });
  const data = histQ.data;
  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, read: readChanges(r.changes, data?.names, T, tl, tx) })), [data, T, tl, tx]);
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (histQ.isPending) {
    return (
      <div className="space-y-4" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2">
            <SkeletonBlock className="h-4 w-56" />
            <SkeletonBlock className="h-3 w-full max-w-md" />
          </div>
        ))}
      </div>
    );
  }
  if (histQ.isError && !data) {
    return <EmptyState tone="danger" icon={AlertTriangle} title={T.errTitle} message={T.errMsg} showUploadLink={false} height="h-56"
      action={<Button variant="secondary" onClick={() => histQ.refetch()} icon={<RotateCw size={14} />}>{T.retry}</Button>} />;
  }
  if (!rows.length) {
    return <EmptyState icon={History} title={T.hEmpty} message="" showUploadLink={false} height="h-56" />;
  }

  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs tabular-nums" style={muted}>{fill(T.hRowsN, { n: NUM.format(total) })}</div>
      <ol>
        {rows.map((r, i) => {
          const Icon = KIND_ICON[r.kind] || Pencil;
          const role = roleOf(r, t);
          return (
            <li key={r.id} className="py-3.5" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
                <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap"
                  style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
                  <Icon size={12} aria-hidden />{T[KIND_LABEL[r.kind]]}
                </span>
                <span className="tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}>{r.at ? WHEN.format(new Date(r.at)) : "—"}</span>
                <span className="inline-flex items-center gap-2 min-w-0 md:ml-auto" style={{ color: "var(--text-1)" }}>
                  {!isSystem(r) && <ProfileAvatar name={tl(r.actor)} colorKey={r.actor} profileKey={r.actor_key || undefined} size={22} />}
                  <span className="min-w-0 [overflow-wrap:anywhere]">{isSystem(r) ? T.hSystem : tl(r.actor)}</span>
                  {role && <span className="text-xs whitespace-nowrap" style={muted}>{role}</span>}
                </span>
              </div>
              {r.reason && <p className="mt-2 text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>{tx(r.reason)}</p>}
              {r.kind === "updated" && r.read.length > 0 ? (
                <dl className="mt-2.5 grid grid-cols-1 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
                  {r.read.map((c, k) => (
                    <div key={k} className="contents">
                      <dt className="text-xs sm:text-[13px] sm:pt-px" style={muted}>{c.label}</dt>
                      <dd className="min-w-0 [overflow-wrap:anywhere] max-sm:mb-1" style={{ color: "var(--text-1)" }}>
                        <span style={{ color: "var(--text-3)", textDecoration: c.old !== "—" ? "line-through" : undefined }}>{c.old}</span>
                        <span className="mx-1.5" style={muted} aria-hidden>→</span>
                        <span className="font-medium">{c.new}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : r.kind !== "updated" && (
                <p className="mt-2 text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>{T[`${KIND_LABEL[r.kind]}Msg`]}</p>
              )}
            </li>
          );
        })}
      </ol>
      <Pagination page={Math.min(page, pageCount)} pageCount={pageCount} total={total} pageSize={PAGE_SIZE}
        onPage={(v) => setPageAt({ of: id, v })} />
    </div>
  );
}
