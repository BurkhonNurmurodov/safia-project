import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { CircleDot, MessageSquareText, RotateCw, Wrench } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import DateRangePicker, { ALL_TIME_FROM } from "../components/ui/DateRangePicker";
import { FilterPanel, OptsFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import SearchInput from "../components/ui/SearchInput";
import TableCard, { Th, EmptyRow } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { PlanRequestAnswer } from "../components/production/PlanRequest";
import { ANSWERS, ICON, INK, REASONS, day, diffPct, num, refusal, when } from "../components/production/planRequestUtil";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { surnameInitial } from "../utils/personName";
import { productionLink } from "../utils/scopeLinks";
import { todayISO } from "../utils/targets";
import api from "../utils/api";

// «Reja so'rovlari» (/plan-requests, 2026-12-23) — a screen of the «Plan» app:
// the requests to lower or raise a SAP line's plan, asked on «Zagruzka fayli»
// and answered here. Two lists: what waits (oldest first, never narrowed by a
// period) and what was answered. A row opens the request; the answer is given
// there, where its reason and comment can be read whole. Rules:
// backend services/plan_requests.py, docs/production-quantities.md.

const NO_LIST = [];
const SIZE = 50;

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

function Status({ r }) {
  const { t } = useLang();
  const Icon = ICON[r.status];
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap" style={{ color: INK[r.status] }}>
      <Icon size={13} className="flex-shrink-0" />{t(`production.planReq.st.${r.status}`)}
    </span>
  );
}

export default function PlanRequests() {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const factorySection = useFactorySection();

  const [view, setView] = useState("waiting");
  const [range, setRange] = useState(null);            // null = all time
  const [brig, setBrig] = useState(NO_LIST);
  const [status, setStatus] = useState(NO_LIST);
  const [reason, setReason] = useState(NO_LIST);
  const [q, setQ] = useState("");
  const [openRow, setOpenRow] = useState(null);
  const [err, setErr] = useState(null);
  const qNow = useDebounced(q.trim(), 350);
  const done = view === "done";
  const today = todayISO();

  const base = useMemo(() => ({
    view,
    ...(brig.length ? { manager_id: brig } : null),
    ...(reason.length ? { reason } : null),
    ...(done && status.length ? { status } : null),
    ...(done && range ? { date_from: range.from, date_to: range.to } : null),
    ...(qNow ? { q: qNow } : null),
  }), [view, brig, reason, status, range, qNow, done]);
  const scoped = useFactoryParams(base);
  // The page belongs to the list it was opened on: any other list starts at 1.
  const listKey = JSON.stringify(scoped);
  const [at, setAt] = useState({ key: listKey, page: 1 });
  const page = at.key === listKey ? at.page : 1;
  const params = useMemo(() => ({ ...scoped, page, size: SIZE }), [scoped, page]);

  const { data, isPending, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ["plan-requests", "register", params],
    queryFn: () => api.get("/api/production/plan-requests/register", { params }).then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const rows = data?.rows ?? NO_LIST;
  const total = data?.total ?? 0;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["plan-requests"] });
    qc.invalidateQueries({ queryKey: ["admin-nav-badges"] });
  };
  const answer = useMutation({
    mutationFn: ({ id, kind, note }) => (kind === "cancel"
      ? api.post(`/api/production/plan-requests/${id}/cancel`)
      : api.post(`/api/production/plan-requests/${id}/decide`, { approve: kind === "approve", note })),
    onSuccess: (_res, v) => {
      refresh();
      qc.invalidateQueries({ queryKey: ["production"] });
      setOpenRow(null);
      toast.success(t(`production.planReq.done.${v.kind}`));
    },
    onError: (e) => { setErr(refusal(e, t) || t("proof.err.failed")); refresh(); },
  });
  const open = (r) => { setErr(null); setOpenRow(r); };

  // ── filters ───────────────────────────────────────────────────────────────
  const units = data?.units ?? NO_LIST;
  const nameOf = (id) => tl(units.find((u) => u.id === id)?.name || "");
  const reasonOf = (k) => t(`production.planReq.reason.${k}`);
  const statusOf = (k) => t(`production.planReq.st.${k}`);
  const brief = (sel, label) => (sel.length === 1 ? label(sel[0])
    : sel.length ? t("plan.nSelected").replace("{n}", sel.length) : "");
  const brigOpts = [...new Set([...brig, ...units.map((u) => u.id)])];
  const sections = [
    ...(factorySection ? [factorySection] : []),
    {
      key: "brig", icon: Wrench, label: t("plan.fBrig"), active: brig.length > 0,
      display: brief(brig, (id) => surnameInitial(nameOf(id))), onClear: () => setBrig(NO_LIST),
      render: () => <OptsFilter searchable opts={brigOpts} sel={brig} onChange={setBrig} labelOf={nameOf} render={nameOf} />,
    },
    {
      key: "reason", icon: MessageSquareText, label: t("production.planReq.why"), active: reason.length > 0,
      display: brief(reason, reasonOf), onClear: () => setReason(NO_LIST),
      render: () => <OptsFilter opts={REASONS} sel={reason} onChange={setReason} labelOf={reasonOf} render={reasonOf} />,
    },
    ...(done ? [{
      key: "status", icon: CircleDot, label: t("production.planReq.status"), active: status.length > 0,
      display: brief(status, statusOf), onClear: () => setStatus(NO_LIST),
      render: () => <OptsFilter opts={ANSWERS} sel={status} onChange={setStatus} labelOf={statusOf} render={statusOf} />,
    }] : []),
  ];
  const narrowed = brig.length > 0 || reason.length > 0 || !!qNow || (done && (status.length > 0 || !!range));

  const pickFrom = (v) => setRange((r) => (v <= ALL_TIME_FROM ? null : { from: v, to: r?.to ?? today }));
  const pickTo = (v) => setRange((r) => (r ? { ...r, to: v } : r));

  const nothing = (
    <div className="py-6">
      <div className="text-sm font-medium" style={{ color: "var(--text-2)" }}>
        {t(done || narrowed ? "production.planReq.nothing" : "production.planReq.none")}
      </div>
      {!narrowed && (
        <div className="text-xs mt-1" style={{ color: "var(--text-3)" }}>{t("production.planReq.nothingHint")}</div>
      )}
    </div>
  );
  const change = (r) => `${num(r.was)} → ${num(r.want)}`;
  const why = (r) => `${reasonOf(r.reason)}${r.comment ? ` — ${tx(r.comment)}` : ""}`;
  // Who and when of the LAST thing that happened: the ask, or its answer.
  const last = (r) => (done
    ? { by: r.closed_by || r.decided_by, at: r.closed_at || r.decided_at }
    : { by: r.asked_by, at: r.asked_at });

  // The product takes what is left (200px at least). Everything on the waiting
  // list has one status, so that column is the answered list's alone.
  const widths = [96, 132, 104, undefined, 72, 132, 68, 190, 118, 106, ...(done ? [136] : [])];

  return (
    <Layout title={t("nav.planRequests")}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SegmentedToggle asTabs value={view} onChange={setView}
          options={[
            ["waiting", `${t("production.planReq.waiting")}${data ? ` · ${data.waiting}` : ""}`],
            ["done", t("production.planReq.tabDone")],
          ]} />
        {done && (
          <DateRangePicker dateFrom={range?.from ?? ALL_TIME_FROM} dateTo={range?.to ?? today}
            setDateFrom={pickFrom} setDateTo={pickTo} compactLabel triggerClassName="px-3 py-2 text-sm" />
        )}
        <FilterPanel sections={sections} />
      </div>

      {isError && !data ? (
        <EmptyState tone="danger" title={t("production.planReq.failed")} showUploadLink={false}
          action={<Button size="sm" variant="secondary" icon={<RotateCw size={12} />} onClick={() => refetch()}>{t("plan.retry")}</Button>} />
      ) : (
        <div style={{ opacity: isPlaceholderData ? 0.6 : 1, transition: "opacity 150ms" }} aria-busy={isPlaceholderData}>
          <TableCard fixed minWidth={widths.reduce((sum, w) => sum + (w ?? 200), 0)} mobileUntil="md"
            title={t(done ? "production.planReq.tabDone" : "production.planReq.waiting")}
            right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{data ? total : " "}</span>}
            toolbar={(
              <SearchInput value={q} onChange={setQ} placeholder={t("production.planReq.search")}
                aria-label={t("production.planReq.search")} className="w-full sm:w-80"
                inputClassName="text-sm max-sm:text-base pl-8 pr-7 py-2" />
            )}
            mobile={(
              <div>
                {isPending && Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="h-3 w-1/2 mt-2" />
                  </div>
                ))}
                {rows.map((r, i) => (
                  <button key={r.id} type="button" onClick={() => open(r)} className="block w-full text-left px-4 py-3 space-y-1"
                    style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
                    <span className="flex justify-between gap-3 text-sm font-semibold">
                      <span className="truncate min-w-0">{tx(r.name || r.sap_code || "")}</span>
                      <span className="whitespace-nowrap tabular-nums flex-shrink-0">{change(r)}</span>
                    </span>
                    <span className="flex justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                      <span className="truncate min-w-0">{day(r.date)} · {r.work_center} · {surnameInitial(tl(r.unit || ""))}</span>
                      <Status r={r} />
                    </span>
                    <span className="block truncate text-xs" style={{ color: "var(--text-2)" }}>{why(r)}</span>
                  </button>
                ))}
                {!isPending && !rows.length && <div className="px-4 text-center">{nothing}</div>}
              </div>
            )}>
            <colgroup>
              {widths.map((w, i) => (
                <col key={i} style={w ? { width: w } : undefined} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <Th label={t("production.planReq.day")} align="left" />
                <Th label={t("plan.fBrig")} align="left" />
                <Th label="SAP" align="left" />
                <Th label={t("production.planReq.product")} align="left" />
                <Th label={t("production.planReq.team")} align="left" />
                <Th label={t("production.planReq.change")} align="right" />
                <Th label={t("production.planReq.diff")} align="right" />
                <Th label={t("production.planReq.why")} align="left" />
                <Th label={t(done ? "production.planReq.decidedBy" : "production.planReq.askedBy")} align="left" />
                <Th label={t("production.planReq.when")} align="left" />
                {done && <Th label={t("production.planReq.status")} align="left" />}
              </tr>
            </thead>
            <tbody>
              {isPending && Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>{widths.map((__, k) => (
                  <td key={k} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>
                ))}</tr>
              ))}
              {rows.map((r) => (
                <tr key={r.id} tabIndex={0} role="button" onClick={() => open(r)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(r); } }}
                  className="cursor-pointer outline-none focus-visible:bg-[var(--bg-inner)]">
                  <td className="px-3 py-2.5 truncate tabular-nums">{day(r.date)}</td>
                  <td className="px-3 py-2.5 truncate" title={tl(r.unit || "")}>{tl(r.unit || "—")}</td>
                  <td className="px-3 py-2.5 truncate tabular-nums">{r.sap_code || "—"}</td>
                  <td className="px-3 py-2.5 truncate" title={tx(r.name || "")}>{tx(r.name || "—")}</td>
                  <td className="px-3 py-2.5 truncate">{r.work_center}</td>
                  <td className="px-3 py-2.5 truncate text-right tabular-nums font-semibold">{change(r)}</td>
                  <td className="px-3 py-2.5 truncate text-right tabular-nums" style={{ color: "var(--text-3)" }}>{diffPct(r.was, r.want) || "—"}</td>
                  <td className="px-3 py-2.5 truncate" title={why(r)}>{why(r)}</td>
                  <td className="px-3 py-2.5 truncate" title={tl(last(r).by || "")}>{tl(last(r).by || "—")}</td>
                  <td className="px-3 py-2.5 truncate tabular-nums" style={{ color: "var(--text-3)" }}>{when(last(r).at)}</td>
                  {done && <td className="px-3 py-2.5 truncate"><Status r={r} /></td>}
                </tr>
              ))}
              {!isPending && !rows.length && <EmptyRow colSpan={widths.length} className="py-6">{nothing}</EmptyRow>}
            </tbody>
          </TableCard>
          <div className="mt-3">
            <Pagination page={page} pageCount={Math.max(1, Math.ceil(total / SIZE))} total={total} pageSize={SIZE}
              onPage={(p) => setAt({ key: listKey, page: p })} />
          </div>
        </div>
      )}

      {openRow && (
        <PlanRequestAnswer r={openRow} busy={answer.isPending ? answer.variables : null} error={err}
          act={data?.can_decide ? (v) => { setErr(null); answer.mutate(v); } : null}
          onOpenFile={() => navigate(productionLink({ unit: openRow.manager_id, date: openRow.date }))}
          onClose={() => setOpenRow(null)} />
      )}
      {toast.node}
    </Layout>
  );
}
