import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { CircleDot, Layers, RotateCw, Wrench } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import DateRangePicker, { ALL_TIME_FROM } from "../components/ui/DateRangePicker";
import { FilterPanel, OptsFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import SearchInput from "../components/ui/SearchInput";
import TableCard, { Th, EmptyRow, nextSort } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { PlanRequestAnswer } from "../components/production/PlanRequest";
import { STATUSES, ICON, INK, day, diffOf, num, pctInk, pctText, refusal, when, whyOf } from "../components/production/planRequestUtil";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { surnameInitial } from "../utils/personName";
import { productionLink } from "../utils/scopeLinks";
import { todayISO } from "../utils/targets";
import { useOpenParam } from "../hooks/useOpenParam";
import api from "../utils/api";

// «Reja o'zgarishlari» (/plan-requests, 2026-12-23) — a screen of the «Plan»
// app: the SAP plans changed on «Zagruzka fayli». Two views over one filter set:
// the report — each brigadir's changed plans against SAP's, in minutes and per
// cent — and the list, every change with its comment. A brigadir in the report
// opens their list; a change opens its card, where an admin approves or rejects
// it and an approved one can be taken back. `?open=<id>` (its notice) opens one. Rules:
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

const ZERO = { lines: 0, down: 0, up: 0, no_labor: 0, sap_min: 0, new_min: 0 };
const mins = (v) => num(Math.round(v));
const signed = (v) => { const n = Math.round(v); return n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : "0"; };

// The report: one row per brigadir, their changed plans against SAP's. Weighed
// in minutes, the one measure a kilogram and a piece share.
function PlanChangeReport({ rows: raw, loading, nothing, nameOf, onOpen }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const [sort, setSort] = useState(null);
  const rows = useMemo(() => {
    const full = (raw ?? NO_LIST).map((r) => ({
      ...r, name: nameOf(r.id), diff: r.new_min - r.sap_min, pct: diffOf(r.sap_min, r.new_min),
    }));
    const { key, dir } = sort ?? { key: "diff", dir: "asc" };       // the biggest cut first
    const sign = dir === "asc" ? 1 : -1;
    return full.sort((a, b) => {
      const x = a[key], y = b[key];
      if (x == null || y == null) return (x == null) - (y == null);
      return sign * (typeof x === "string" ? x.localeCompare(y) : x - y);
    });
  }, [raw, sort, nameOf]);
  const total = rows.reduce((s, r) => {
    const o = { ...s };
    for (const k of Object.keys(ZERO)) o[k] += r[k];
    return o;
  }, ZERO);
  const totalPct = diffOf(total.sap_min, total.new_min);
  const onSort = (k) => setSort((s) => nextSort(s, k, k === "name" ? "asc" : "desc"));
  const said = (r) => (r.comments ?? NO_LIST).map(tx).join(" · ");
  const head = (k, label, hint) => <Th label={t(label)} k={k} sort={sort} onSort={onSort} align="right" hint={hint && t(hint)} />;
  const widths = [180, 104, 116, 96, 124, 132, 104, 84, undefined];
  const n = "px-3 py-2.5 text-right tabular-nums";
  const figures = (r, pct) => (
    <>
      <td className={`${n} font-semibold`}>{num(r.lines)}</td>
      <td className={n}>{num(r.down)}</td>
      <td className={n}>{num(r.up)}</td>
      <td className={n} style={{ color: "var(--text-2)" }}>{mins(r.sap_min)}</td>
      <td className={n}>{mins(r.new_min)}</td>
      <td className={n}>{signed(r.new_min - r.sap_min)}</td>
      <td className={`${n} font-semibold`} style={{ color: pctInk(pct) }}>{pctText(pct)}</td>
    </>
  );
  return (
    <TableCard fixed minWidth={widths.reduce((s, w) => s + (w ?? 190), 0)} mobileUntil="md"
      title={t("production.planReq.tabReport")}
      right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{raw ? rows.length : " "}</span>}
      footer={(
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
          {t("production.planReq.reportNote")}
          {total.no_labor > 0 && ` ${t("production.planReq.noLabor").replace("{n}", total.no_labor)}`}
        </p>
      )}
      mobile={(
        <div>
          {loading && Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
              <SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="h-3 w-1/2 mt-2" />
            </div>
          ))}
          {[...rows, ...(rows.length > 1 ? [{ ...total, id: "total", name: t("production.planReq.total"), pct: totalPct }] : [])].map((r, i) => {
            const body = (
              <>
                <span className="flex justify-between gap-3 text-sm font-semibold">
                  <span className="truncate min-w-0">{r.name}</span>
                  <span className="tabular-nums flex-shrink-0" style={{ color: pctInk(r.pct) }}>{pctText(r.pct)}</span>
                </span>
                <span className="block text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
                  {t("production.planReq.lines")}: {num(r.lines)} (↓ {num(r.down)} · ↑ {num(r.up)}) · {mins(r.sap_min)} → {mins(r.new_min)} {t("production.minUnit")}
                </span>
                {said(r) && <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>{said(r)}</span>}
              </>
            );
            const box = { className: "block w-full text-left px-4 py-3 space-y-1", style: { borderTop: i ? "1px solid var(--border)" : undefined } };
            return r.id !== "total" ? <button key={r.id} type="button" onClick={() => onOpen(r.id)} {...box}>{body}</button>
              : <div key={r.id} {...box}>{body}</div>;
          })}
          {!loading && !rows.length && <div className="px-4 text-center">{nothing}</div>}
        </div>
      )}>
      <colgroup>{widths.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
      <thead>
        <tr>
          <Th label={t("plan.fBrig")} k="name" sort={sort} onSort={onSort} align="left" />
          {head("lines", "production.planReq.lines", "production.planReq.linesHint")}
          {head("down", "production.planReq.down")}
          {head("up", "production.planReq.up")}
          {head("sap_min", "production.planReq.sapMin")}
          {head("new_min", "production.planReq.newMin")}
          {head("diff", "production.planReq.diffMin")}
          {head("pct", "production.planReq.pct", "production.planReq.pctHint")}
          <Th label={t("production.planReq.comments")} align="left" />
        </tr>
      </thead>
      <tbody>
        {loading && Array.from({ length: 6 }).map((_, i) => (
          <tr key={i}>{widths.map((__, k) => <td key={k} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>)}</tr>
        ))}
        {rows.map((r) => (
          <tr key={r.id} tabIndex={0} role="button" onClick={() => onOpen(r.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(r.id); } }}
            className="cursor-pointer outline-none focus-visible:bg-[var(--bg-inner)]">
            <td className="px-3 py-2.5 truncate font-medium" title={r.name}>{r.name}</td>
            {figures(r, r.pct)}
            <td className="px-3 py-2.5 truncate" title={said(r)}>{said(r) || "—"}</td>
          </tr>
        ))}
        {rows.length > 1 && (
          <tr style={{ background: "var(--bg-inner)" }}>
            <td className="px-3 py-2.5 font-semibold">{t("production.planReq.total")}</td>
            {figures(total, totalPct)}
            <td />
          </tr>
        )}
        {!loading && !rows.length && <EmptyRow colSpan={widths.length} className="py-6">{nothing}</EmptyRow>}
      </tbody>
    </TableCard>
  );
}

export default function PlanRequests() {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const factorySection = useFactorySection();

  const [view, setView] = useState("report");
  const [shift, setShift] = useState(null);
  const [range, setRange] = useState(null);            // null = all time
  const [brig, setBrig] = useState(NO_LIST);
  const [status, setStatus] = useState(NO_LIST);
  const [q, setQ] = useState("");
  const [openRow, setOpenRow] = useState(null);
  const [err, setErr] = useState(null);
  const qNow = useDebounced(q.trim(), 350);
  const list = view === "list";
  const today = todayISO();

  const scope = useMemo(() => ({
    ...(shift ? { shift } : null),
    ...(brig.length ? { manager_id: brig } : null),
    ...(range ? { date_from: range.from, date_to: range.to } : null),
  }), [shift, brig, range]);
  const base = useMemo(() => ({
    ...scope, view: "all",
    ...(status.length ? { status } : null),
    ...(qNow ? { q: qNow } : null),
  }), [scope, status, qNow]);
  const scoped = useFactoryParams(base);
  // The page belongs to the list it was opened on: any other list starts at 1.
  const listKey = JSON.stringify(scoped);
  const [at, setAt] = useState({ key: listKey, page: 1 });
  const page = at.key === listKey ? at.page : 1;
  const params = useMemo(() => ({ ...scoped, page, size: SIZE }), [scoped, page]);

  const { data, isPending, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ["plan-requests", "register", params],
    queryFn: () => api.get("/api/production/plan-requests/register", { params }).then((r) => r.data),
    enabled: list,
    placeholderData: keepPreviousData,
    staleTime: 0,          // the device's kept copy may still show an answered one waiting
    refetchInterval: 60_000,
  });
  const reportParams = useFactoryParams(scope);
  const rep = useQuery({
    queryKey: ["plan-requests", "report", reportParams],
    queryFn: () => api.get("/api/production/plan-requests/report", { params: reportParams }).then((r) => r.data),
    enabled: !list,
    placeholderData: keepPreviousData,
    staleTime: 0,          // the device's kept copy may still show an answered one waiting
    refetchInterval: 60_000,
  });
  // The change a notice points at: its card, over the list it stands in.
  const [openId, openDone] = useOpenParam("open");
  const one = useQuery({
    queryKey: ["plan-requests", "one", openId],
    queryFn: () => api.get(`/api/production/plan-requests/${openId}`).then((r) => r.data),
    enabled: /^\d+$/.test(openId ?? ""),
    staleTime: 0,
  });
  const gone = !!openId && one.isError;
  const sayFailed = toast.error;
  useEffect(() => {
    if (gone) { sayFailed(t("production.planReq.failed")); openDone(); }
  }, [gone, sayFailed, openDone, t]);
  const card = openRow ?? (openId ? one.data?.row : null);
  const powers = openRow ? data : one.data;
  const closeCard = () => { setOpenRow(null); openDone(); };
  const rows = data?.rows ?? NO_LIST;
  const total = data?.total ?? 0;
  const waiting = (list ? data : rep.data)?.waiting ?? 0;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["plan-requests"] });
    qc.invalidateQueries({ queryKey: ["admin-nav-badges"] });
  };
  const answer = useMutation({
    mutationFn: ({ id, kind, note }) => (kind === "cancel" || kind === "drop"
      ? api.post(`/api/production/plan-requests/${id}/cancel`)
      : api.post(`/api/production/plan-requests/${id}/decide`, { approve: kind === "approve", note })),
    onSuccess: (_res, v) => {
      refresh();
      qc.invalidateQueries({ queryKey: ["production"] });
      closeCard();
      toast.success(t(`production.planReq.done.${v.kind}`));
    },
    onError: (e) => { setErr(refusal(e, t) || t("proof.err.failed")); refresh(); },
  });
  const open = (r) => { setErr(null); setOpenRow(r); };

  // ── filters ───────────────────────────────────────────────────────────────
  const units = (list ? data : rep.data)?.units ?? data?.units ?? rep.data?.units ?? NO_LIST;
  const nameOf = (id) => tl(units.find((u) => u.id === id)?.name || "");
  const statusOf = (k) => t(`production.planReq.st.${k}`);
  const brief = (sel, label) => (sel.length === 1 ? label(sel[0])
    : sel.length ? t("plan.nSelected").replace("{n}", sel.length) : "");
  const shiftLabel = shift ? `${t("filter.shift")} ${shift}` : null;
  const brigOpts = [...new Set([...brig, ...units.filter((u) => !shift || u.shift === shift).map((u) => u.id)])];
  // A brigadir of the other shift would leave a filter naming nobody on screen.
  const pickShift = (v) => {
    setShift(v);
    if (v) setBrig((sel) => sel.filter((id) => units.find((u) => u.id === id)?.shift === v));
  };
  const sections = [
    ...(factorySection ? [factorySection] : []),
    {
      key: "shift", icon: Layers, label: t("filter.shift"), active: shift != null,
      display: shift != null ? `S${shift}` : "", onClear: () => pickShift(null),
      render: () => (
        <SegmentedToggle fill value={shift} onChange={pickShift}
          options={[[null, t("filter.all")], [1, "S1"], [2, "S2"]]} />
      ),
    },
    {
      key: "brig", icon: Wrench, label: t("plan.fBrig"), active: brig.length > 0,
      display: brief(brig, (id) => surnameInitial(nameOf(id))), onClear: () => setBrig(NO_LIST),
      render: () => <OptsFilter searchable opts={brigOpts} sel={brig} onChange={setBrig} labelOf={nameOf} render={nameOf}
        note={shiftLabel ? t("plan.narrowedBy").replace("{x}", shiftLabel).replace("{n}", brigOpts.length) : null} />,
    },
    ...(list ? [{
      key: "status", icon: CircleDot, label: t("production.planReq.status"), active: status.length > 0,
      display: brief(status, statusOf), onClear: () => setStatus(NO_LIST),
      render: () => <OptsFilter opts={STATUSES} sel={status} onChange={setStatus} labelOf={statusOf} render={statusOf} />,
    }] : []),
  ];
  const narrowed = brig.length > 0 || shift != null || !!range || (list && (status.length > 0 || !!qNow));

  const pickFrom = (v) => setRange((r) => (v <= ALL_TIME_FROM ? null : { from: v, to: r?.to ?? today }));
  const pickTo = (v) => setRange((r) => (r ? { ...r, to: v } : r));

  const nothing = (
    <div className="py-6">
      <div className="text-sm font-medium" style={{ color: "var(--text-2)" }}>
        {t("production.planReq.nothing")}
      </div>
      {!narrowed && (
        <div className="text-xs mt-1" style={{ color: "var(--text-3)" }}>{t("production.planReq.nothingHint")}</div>
      )}
    </div>
  );
  const why = (r) => whyOf(r, t, tx);
  const pctOf = (r) => diffOf(r.sap_plan, r.want);
  // Coloured only where the change was applied: a refused one moved nothing.
  const inkOf = (r) => (r.status === "approved" ? pctInk(pctOf(r)) : "var(--text-3)");
  // Who and when of the LAST thing that happened to it.
  const last = (r) => ({
    by: r.closed_by || r.decided_by || r.asked_by, at: r.closed_at || r.decided_at || r.asked_at,
  });
  const openUnit = (id) => { setBrig([id]); setView("list"); };

  // The product takes what is left (200px at least).
  const widths = [96, 132, 104, undefined, 72, 92, 100, 76, 178, 190, 118, 106];
  const shown = list ? { isError, data, refetch } : rep;
  const fade = list ? isPlaceholderData : rep.isPlaceholderData;

  return (
    <Layout title={t("nav.planRequests")}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SegmentedToggle asTabs value={view} onChange={setView}
          options={[
            ["report", t("production.planReq.tabReport")],
            ["list", waiting ? `${t("production.planReq.tabList")} · ${waiting}` : t("production.planReq.tabList")],
          ]} />
        <DateRangePicker dateFrom={range?.from ?? ALL_TIME_FROM} dateTo={range?.to ?? today}
          setDateFrom={pickFrom} setDateTo={pickTo} compactLabel triggerClassName="px-3 py-2 text-sm" />
        <FilterPanel sections={sections} />
      </div>

      {shown.isError && !shown.data ? (
        <EmptyState tone="danger" title={t("production.planReq.failed")} showUploadLink={false}
          action={<Button size="sm" variant="secondary" icon={<RotateCw size={12} />} onClick={() => shown.refetch()}>{t("plan.retry")}</Button>} />
      ) : (
        <div style={{ opacity: fade ? 0.6 : 1, transition: "opacity 150ms" }} aria-busy={fade}>
          {!list ? (
            <PlanChangeReport rows={rep.data?.rows} loading={rep.isPending} nothing={nothing}
              nameOf={nameOf} onOpen={openUnit} />
          ) : (<>
          <TableCard fixed minWidth={widths.reduce((sum, w) => sum + (w ?? 200), 0)} mobileUntil="md"
            title={t("production.planReq.list")}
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
                      <span className="whitespace-nowrap tabular-nums flex-shrink-0">{num(r.sap_plan)} → {num(r.want)} <span style={{ color: inkOf(r) }}>{pctText(pctOf(r))}</span></span>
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
                <Th label={t("production.col.sapPlan")} align="right" />
                <Th label={t("production.planReq.want")} align="right" />
                <Th label={t("production.planReq.pct")} align="right" hint={t("production.planReq.pctHint")} />
                <Th label={t("production.planReq.status")} align="left" />
                <Th label={t("production.planReq.comment")} align="left" />
                <Th label={t("production.planReq.who")} align="left" />
                <Th label={t("production.planReq.when")} align="left" />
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
                  <td className="px-3 py-2.5 truncate text-right tabular-nums" style={{ color: "var(--text-2)" }}>{num(r.sap_plan)}</td>
                  <td className="px-3 py-2.5 truncate text-right tabular-nums font-semibold">{num(r.want)}</td>
                  <td className="px-3 py-2.5 truncate text-right tabular-nums font-medium" style={{ color: inkOf(r) }}>{pctText(pctOf(r))}</td>
                  <td className="px-3 py-2.5 truncate"><Status r={r} /></td>
                  <td className="px-3 py-2.5 truncate" title={why(r)}>{why(r)}</td>
                  <td className="px-3 py-2.5 truncate" title={tl(last(r).by || "")}>{tl(last(r).by || "—")}</td>
                  <td className="px-3 py-2.5 truncate tabular-nums" style={{ color: "var(--text-3)" }}>{when(last(r).at)}</td>
                </tr>
              ))}
              {!isPending && !rows.length && <EmptyRow colSpan={widths.length} className="py-6">{nothing}</EmptyRow>}
            </tbody>
          </TableCard>
          <div className="mt-3">
            <Pagination page={page} pageCount={Math.max(1, Math.ceil(total / SIZE))} total={total} pageSize={SIZE}
              onPage={(p) => setAt({ key: listKey, page: p })} />
          </div>
          </>)}
        </div>
      )}

      {card && (
        <PlanRequestAnswer r={card} busy={answer.isPending ? answer.variables : null} error={err}
          judge={powers?.can_decide} act={powers?.can_undo ? (v) => { setErr(null); answer.mutate(v); } : null}
          onOpenFile={() => navigate(productionLink({ unit: card.manager_id, date: card.date }))}
          onClose={closeCard} />
      )}
      {toast.node}
    </Layout>
  );
}
