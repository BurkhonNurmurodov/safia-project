import { Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { ChevronDown, CircleDot, Layers, RotateCw, Wrench } from "lucide-react";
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
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { PlanDiff, PlanRequestAnswer } from "../components/production/PlanRequest";
import PlanAnalysis from "../components/production/PlanAnalysis";
import { STATUSES, ICON, INK, KIND_ICON, KIND_INK, day, diffOf, num, pctText, refusal, whyOf } from "../components/production/planRequestUtil";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { surnameInitial } from "../utils/personName";
import { productionLink } from "../utils/scopeLinks";
import { todayISO } from "../utils/targets";
import { useOpenParam } from "../hooks/useOpenParam";
import api from "../utils/api";

// «Reja o'zgarishlari» (/plan-requests, 2026-12-23) — a screen of the «Plan»
// app: the SAP plans changed on «Zagruzka fayli». Concept: SAP's plan is the
// zero line — «Tahlil» draws how far the plans moved from it (tiles, the days,
// who and what — components/production/PlanAnalysis.jsx) and under the picture
// stands the change itself: a brigadir's line opens into the products (SAP's
// plan → the new one, the difference, the comment). Three views over one filter
// set: that one (changes in force), every request, and the ones waiting for an
// answer. A row opens its card, where an admin approves
// or rejects it and an approved one can be taken back. `?open=<id>` (its notice)
// opens one. Rules: backend services/plan_requests.py,
// docs/production-quantities.md.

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

// Minutes of work in the unit a person says: «40 min», «33,8 hours».
const workText = (min, t) => {
  const a = Math.abs(min), sign = a < 0.5 ? "" : min > 0 ? "+" : "−";
  const [k, n] = a < 59.5 ? ["minutes", Math.round(a)] : ["hours", Math.round(a / 6) / 10];
  return sign + t(`production.planReq.${k}`).replace("{n}", num(n));
};

// «↓ 3 lowered · ↑ 2 raised · + 1 added», only what there is.
function Kinds({ r, className = "" }) {
  const { t } = useLang();
  const n = { down: r.down, up: r.up - r.added, added: r.added };
  return (
    <span className={`inline-flex flex-wrap gap-x-3 text-xs tabular-nums ${className}`} style={{ color: "var(--text-2)" }}>
      {Object.keys(n).filter((k) => n[k] > 0).map((k) => {
        const Icon = KIND_ICON[k];
        return (
          <span key={k} className="inline-flex items-center gap-1 whitespace-nowrap">
            <Icon size={12} aria-hidden style={{ color: KIND_INK[k] }} />{num(n[k])} {t(`production.planReq.n.${k}`)}
          </span>
        );
      })}
    </span>
  );
}

// How much work the changes added or took away, against SAP's plan.
function Work({ r, label = true }) {
  const { t } = useLang();
  const pct = diffOf(r.sap_min, r.new_min);
  if (r.no_labor >= r.lines) return null;      // no Трудоемкость: nothing to say
  return (
    <span className="text-xs whitespace-nowrap tabular-nums" title={t("production.planReq.workHint")} style={{ color: "var(--text-2)" }}>
      {label && `${t("production.planReq.work")}: `}
      <span className="font-semibold" style={{ color: "var(--text-1)" }}>{workText(r.new_min - r.sap_min, t)}</span>
      {pct != null && ` (${pctText(pct)})`}
    </span>
  );
}

const SUMS = ["lines", "down", "up", "added", "no_labor", "sap_min", "new_min"];

// Who changed what. A brigadir's line folds open into their products; while the
// whole list is about a screen long, every line stands open already.
const OPEN_UP_TO = 25;

function PlanChangeReport({ rows: raw, loading, nothing, nameOf, uomOf, onOpen, onAll, plain }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const [turned, setTurned] = useState({});
  const groups = useMemo(() => [...(raw ?? NO_LIST)].sort((a, b) =>      // the biggest change of work first
    Math.abs(b.new_min - b.sap_min) - Math.abs(a.new_min - a.sap_min) || b.lines - a.lines), [raw]);
  const all = Object.fromEntries(SUMS.map((k) => [k, groups.reduce((s, r) => s + (r[k] ?? 0), 0)]));
  const solo = groups.length === 1;
  const isOpen = (id) => turned[id] ?? all.lines <= OPEN_UP_TO;
  const turn = (id) => setTurned((m) => ({ ...m, [id]: !isOpen(id) }));
  const widths = [undefined, 96, 96, 124, 156, 280];
  const cell = "px-3 py-2.5 truncate";
  const more = (g) => (g.items && g.lines > g.items.length
    ? t("production.planReq.more").replace("{n}", num(g.lines - g.items.length)) : null);
  const head = (g) => {
    const name = nameOf(g.id);
    return (
      <>
        <ChevronDown size={15} aria-hidden className="flex-shrink-0"
          style={{ color: "var(--text-3)", transform: isOpen(g.id) ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
        <ProfileAvatar name={name} colorKey={g.name} profileKey={`supervisor:${g.id}`} size={28} />
        <span className="text-sm font-semibold truncate min-w-0" style={{ color: "var(--text-1)" }}>{name}</span>
      </>
    );
  };
  return (
    <TableCard fixed minWidth={widths.reduce((s, w) => s + (w ?? 220), 0)} mobileUntil="md" hover={false}
      headSize={plain ? "sm" : "lg"}
      title={plain ? t("production.planReq.an.changes") : loading ? <SkeletonBlock className="h-4 w-64" />
        : groups.length ? t("production.planReq.headline").replace("{n}", num(all.lines)) : undefined}
      subtitle={!plain && groups.length ? <Kinds r={all} className="mt-1" /> : undefined}
      right={!plain && groups.length ? <Work r={all} /> : undefined}
      footer={groups.length && (!plain || all.no_labor > 0) ? (
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
          {!plain && `${t("production.planReq.reportNote")} `}
          {all.no_labor > 0 && t("production.planReq.noLabor").replace("{n}", all.no_labor)}
        </p>
      ) : undefined}
      mobile={(
        <div>
          {loading && Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="px-4 py-3" style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
              <SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="h-3 w-1/2 mt-2" />
            </div>
          ))}
          {groups.map((g, i) => (
            <div key={g.id} style={{ borderTop: i ? "1px solid var(--border)" : undefined }}>
              <button type="button" aria-expanded={isOpen(g.id)} onClick={() => turn(g.id)}
                className="press-none block w-full text-left px-4 py-3" style={{ background: "var(--bg-inner)" }}>
                <span className="flex items-center gap-2">{head(g)}</span>
                {!solo && <span className="flex flex-wrap justify-between gap-x-3 gap-y-1 mt-1.5 pl-[23px]"><Kinds r={g} />{!plain && <Work r={g} label={false} />}</span>}
              </button>
              {isOpen(g.id) && (g.items ?? NO_LIST).map((r) => (
                <button key={r.id} type="button" onClick={() => onOpen(r)} className="block w-full text-left px-4 py-3 space-y-1"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <span className="flex justify-between gap-3 text-sm font-semibold">
                    <span className="truncate min-w-0">{tx(r.name || r.sap_code || "")}</span><PlanDiff r={r} />
                  </span>
                  <span className="flex justify-between gap-3 text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
                    <span>SAP {num(r.sap_plan)} → <b style={{ color: "var(--text-1)" }}>{num(r.want)}</b> {uomOf(r)}</span>
                    <span style={{ color: "var(--text-3)" }}>{day(r.date)}</span>
                  </span>
                  <span className="block text-xs" style={{ color: "var(--text-2)" }}>{whyOf(r, t, tx)}</span>
                </button>
              ))}
              {isOpen(g.id) && more(g) && (
                <div className="px-4 py-2" style={{ borderTop: "1px solid var(--border)" }}>
                  <Button size="sm" variant="ghost" onClick={() => onAll(g.id)}>{more(g)}</Button>
                </div>
              )}
            </div>
          ))}
          {!loading && !groups.length && <div className="px-4 text-center">{nothing}</div>}
        </div>
      )}>
      <colgroup>{widths.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
      <thead>
        <tr>
          <Th label={t("production.planReq.product")} align="left" />
          <Th label={t("production.planReq.day")} align="left" />
          <Th label={t("production.col.sapPlan")} align="right" />
          <Th label={t("production.planReq.want")} align="right" />
          <Th label={t("production.planReq.diff")} align="left" hint={t("production.planReq.pctHint")} />
          <Th label={t("production.planReq.comment")} align="left" />
        </tr>
      </thead>
      <tbody>
        {loading && Array.from({ length: 6 }).map((_, i) => (
          <tr key={i}>{widths.map((__, k) => <td key={k} className={cell}><SkeletonBlock className="h-4 w-full" /></td>)}</tr>
        ))}
        {groups.map((g) => (
          <Fragment key={g.id}>
            <tr style={{ background: "var(--bg-inner)" }}>
              <td colSpan={widths.length} className="p-0">
                <button type="button" aria-expanded={isOpen(g.id)} onClick={() => turn(g.id)}
                  className="press-none w-full flex items-center gap-2.5 px-3 py-2 text-left outline-none focus-visible:bg-[var(--bg-accent)] hover:bg-[var(--bg-accent)]">
                  {head(g)}
                  {!solo && <><Kinds r={g} className="ml-2" />{!plain && <span className="ml-auto"><Work r={g} /></span>}</>}
                </button>
              </td>
            </tr>
            {isOpen(g.id) && (g.items ?? NO_LIST).map((r) => (
              <PressRow key={r.id} onPress={() => onOpen(r)}>
                <td className={`${cell} !pl-[74px]`}><Product r={r} /></td>
                <td className={`${cell} tabular-nums`} style={{ color: "var(--text-2)" }}>{day(r.date)}</td>
                <td className={`${cell} text-right tabular-nums`} style={{ color: "var(--text-2)" }}>{num(r.sap_plan)}</td>
                <td className={`${cell} text-right`}><NewPlan r={r} uomOf={uomOf} /></td>
                <td className={cell}><PlanDiff r={r} /></td>
                <td className={cell} title={whyOf(r, t, tx)}>{whyOf(r, t, tx)}</td>
              </PressRow>
            ))}
            {isOpen(g.id) && more(g) && (
              <tr><td colSpan={widths.length} className="px-3 py-1.5 !pl-[64px]">
                <Button size="sm" variant="ghost" onClick={() => onAll(g.id)}>{more(g)}</Button>
              </td></tr>
            )}
          </Fragment>
        ))}
        {!loading && !groups.length && <EmptyRow colSpan={widths.length} className="py-6">{nothing}</EmptyRow>}
      </tbody>
    </TableCard>
  );
}

function PressRow({ onPress, children }) {
  return (
    <tr tabIndex={0} role="button" onClick={onPress}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPress(); } }}
      className="cursor-pointer outline-none hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]">{children}</tr>
  );
}

function Product({ r }) {
  const { tx } = useTranslit();
  const code = [r.sap_code, r.work_center].filter(Boolean).join(" · ");
  return (
    <span title={[tx(r.name || ""), code].filter(Boolean).join(" · ")}>
      <span className="font-medium">{tx(r.name || "—")}</span>
      <span className="ml-2 tabular-nums" style={{ color: "var(--text-3)" }}>{code}</span>
    </span>
  );
}

const NewPlan = ({ r, uomOf }) => (
  <span className="tabular-nums"><span className="font-semibold">{num(r.want)}</span>
    {uomOf(r) && <span className="ml-1" style={{ color: "var(--text-3)" }}>{uomOf(r)}</span>}</span>
);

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
  const list = view !== "report";          // "all" requests · "waiting" for an answer
  const answering = view === "waiting";
  const today = todayISO();

  const scope = useMemo(() => ({
    ...(shift ? { shift } : null),
    ...(brig.length ? { manager_id: brig } : null),
    ...(range ? { date_from: range.from, date_to: range.to } : null),
  }), [shift, brig, range]);
  const base = useMemo(() => ({
    ...scope, view: "all",
    ...(answering ? { status: ["asked"] } : status.length ? { status } : null),
    ...(qNow ? { q: qNow } : null),
  }), [scope, status, qNow, answering]);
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
  const an = useQuery({
    queryKey: ["plan-requests", "analysis", reportParams],
    queryFn: () => api.get("/api/production/plan-requests/analysis", { params: reportParams }).then((r) => r.data),
    enabled: !list,
    placeholderData: keepPreviousData,
    staleTime: 0,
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
  const powers = openRow ? (list ? data : rep.data) : one.data;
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
    ...(view === "all" ? [{
      key: "status", icon: CircleDot, label: t("production.planReq.status"), active: status.length > 0,
      display: brief(status, statusOf), onClear: () => setStatus(NO_LIST),
      render: () => <OptsFilter opts={STATUSES} sel={status} onChange={setStatus} labelOf={statusOf} render={statusOf} />,
    }] : []),
  ];
  const narrowed = brig.length > 0 || shift != null || !!range || (view === "all" && status.length > 0) || (list && !!qNow);

  const pickFrom = (v) => setRange((r) => (v <= ALL_TIME_FROM ? null : { from: v, to: r?.to ?? today }));
  const pickTo = (v) => setRange((r) => (r ? { ...r, to: v } : r));

  const nothing = (
    <div className="py-6">
      <div className="text-sm font-medium" style={{ color: "var(--text-2)" }}>
        {t(`production.planReq.${answering ? "nothingWaits" : "nothing"}`)}
      </div>
      {!narrowed && !answering && (
        <div className="text-xs mt-1" style={{ color: "var(--text-3)" }}>{t("production.planReq.nothingHint")}</div>
      )}
    </div>
  );
  const why = (r) => whyOf(r, t, tx);
  const uomOf = (r) => {
    const key = `production.uom.${r.uom}`, said = r.uom ? t(key) : "";
    return said === key ? r.uom : said;
  };
  const openUnit = (id) => { setBrig([id]); setStatus(["approved"]); setView("all"); };
  const openProduct = (p) => { setQ(p.sap_code || p.name || ""); setStatus(["approved"]); setView("all"); };

  // The product takes what is left (190px at least): whole on a laptop beside the menu.
  const widths = [100, 134, undefined, 80, 100, 138, 180, answering ? 132 : 182];
  const left = widths.reduce((sum, w) => sum + (w ?? 190), 0);
  const shown = list ? { isError, data, refetch } : {
    isError: rep.isError || an.isError, data: rep.data && an.data,
    refetch: () => { rep.refetch(); an.refetch(); },
  };
  const fade = list ? isPlaceholderData : rep.isPlaceholderData || an.isPlaceholderData;
  const changed = rep.isPending || (rep.data?.rows?.length ?? 0) > 0;

  return (
    <Layout title={t("nav.planRequests")}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SegmentedToggle asTabs value={view} onChange={setView}
          options={[
            ["report", t("production.planReq.tabReport")],
            ["all", t("production.planReq.tabList")],
            ["waiting", waiting ? `${t("production.planReq.tabWaiting")} · ${waiting}` : t("production.planReq.tabWaiting")],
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
            <div className="space-y-4">
              <PlanAnalysis data={an.data} loading={an.isPending} range={range} today={today} empty={nothing}
                nameOf={nameOf} onUnit={(id) => setBrig([id])} onProduct={openProduct} onWaiting={() => setView("waiting")} />
              {changed && (
                <PlanChangeReport plain rows={rep.data?.rows} loading={rep.isPending} nothing={nothing}
                  nameOf={nameOf} uomOf={uomOf} onOpen={open} onAll={openUnit} />
              )}
            </div>
          ) : (<>
          <TableCard fixed minWidth={left} mobileUntil="md"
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
                      <PlanDiff r={r} />
                    </span>
                    <span className="flex justify-between gap-3 text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
                      <span>SAP {num(r.sap_plan)} → <b style={{ color: "var(--text-1)" }}>{num(r.want)}</b> {uomOf(r)}</span>
                      <Status r={r} />
                    </span>
                    <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>{day(r.date)} · {tl(r.unit || "")}</span>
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
                <Th label={t("production.planReq.product")} align="left" />
                <Th label={t("production.col.sapPlan")} align="right" />
                <Th label={t("production.planReq.want")} align="right" />
                <Th label={t("production.planReq.diff")} align="left" hint={t("production.planReq.pctHint")} />
                <Th label={t("production.planReq.comment")} align="left" />
                <Th label={answering ? "" : t("production.planReq.status")} align="left" />
              </tr>
            </thead>
            <tbody>
              {isPending && Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>{widths.map((__, k) => (
                  <td key={k} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>
                ))}</tr>
              ))}
              {rows.map((r) => (
                <PressRow key={r.id} onPress={() => open(r)}>
                  <td className="px-3 py-2.5 truncate tabular-nums">{day(r.date)}</td>
                  <td className="px-3 py-2.5 truncate" title={tl(r.unit || "")}>{tl(r.unit || "—")}</td>
                  <td className="px-3 py-2.5 truncate"><Product r={r} /></td>
                  <td className="px-3 py-2.5 truncate text-right tabular-nums" style={{ color: "var(--text-2)" }}>{num(r.sap_plan)}</td>
                  <td className="px-3 py-2.5 truncate text-right"><NewPlan r={r} uomOf={uomOf} /></td>
                  <td className="px-3 py-2.5 truncate"><PlanDiff r={r} /></td>
                  <td className="px-3 py-2.5 truncate" title={why(r)}>{why(r)}</td>
                  <td className={`px-3 truncate ${answering ? "py-1.5 text-center" : "py-2.5"}`}>
                    {answering && data?.can_decide
                      ? <Button size="sm" onClick={(e) => { e.stopPropagation(); open(r); }}>{t("production.planReq.answer")}</Button>
                      : <Status r={r} />}
                  </td>
                </PressRow>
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
          judge={powers?.can_decide} undo={powers?.can_undo} act={powers?.can_undo ? (v) => { setErr(null); answer.mutate(v); } : null}
          onOpenFile={() => navigate(productionLink({ unit: card.manager_id, date: card.date }))}
          onClose={closeCard} />
      )}
      {toast.node}
    </Layout>
  );
}
