// «Liderlar KPI» (/leaders-kpi) — the leaders' five KPIs on ONE page, as a
// leaderboard, month by month (2026-10-19, the operator's rulings; it merged
// /worker-concerns, /turnover and /foreign-objects, which now redirect here).
// A sixth tab, plan fulfilment, was added on 2026-10-23 and removed on
// 2026-11-06 (the operator: it was never one of the leaders' KPIs).
//
// One question per screen: «which cell — and so which owner — stands where
// this month, and why». Six tabs over ONE request (`GET /api/leaders-kpi`):
// the board (one row per OWNED cell, the Σ of five KPI scores × weights out
// of 5), then one tab per KPI — all five the platform computes (worker
// concerns · turnover · foreign objects · category compliance · the
// technologists' audit, live from 2026-11-06 off `public.audit`: one summary
// line, then a ranking whose card header switches to its register). The month,
// the plant / shift / brigadir scope and the search are
// shared by every tab. `services/leaders_kpi.py` computes; this page never
// re-derives a figure, only filters what it shows.
import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertTriangle, FileSpreadsheet, Layers, RefreshCw, Trophy, UserCog } from "lucide-react";
import Layout from "../components/layout/Layout";
import DateRangePicker from "../components/ui/DateRangePicker";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import Button from "../components/ui/Button";
import SearchInput from "../components/ui/SearchInput";
import EmptyState from "../components/ui/EmptyState";
import { useToast } from "../components/ui/Toast";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import { SkeletonBlock, SkeletonTable } from "../components/ui/Skeleton";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useAuth } from "../context/AuthContext";
import { useTranslit } from "../utils/transliterate";
import { usePersistentState } from "../hooks/usePersistentState";
import { usePageAccess } from "../hooks/usePageAccess";
import { useCapabilities } from "../hooks/useCapabilities";
import { canAccessPage } from "../config/pages";
import api from "../utils/api";
import { exportXlsx } from "../utils/exportXlsx";
import { useUrlScope } from "../hooks/useUrlScope";
import { idsParam, shiftParam } from "../utils/scopeLinks";
import { TXT, fill } from "./leadersKpiText";
import { TXT as TXT_T } from "./turnoverText";
import { TXT as TXT_F } from "./foreignObjectsText";
import LeaderboardTab from "../components/kpi/LeaderboardTab";
import ConcernsTab from "../components/kpi/ConcernsTab";
import TurnoverTab from "../components/kpi/TurnoverTab";
import ForeignTab from "../components/kpi/ForeignTab";
import ComplianceTab from "../components/kpi/ComplianceTab";
import AuditTab from "../components/kpi/AuditTab";
import AuditExplain from "../components/kpi/AuditExplain";
import CellKpiModal from "../components/kpi/CellKpiModal";
import KpiRulesModal from "../components/kpi/KpiRulesModal";
import { ConcernsCellModal, ConcernDetailModal } from "../components/kpi/ConcernsPieces";
import TurnoverExplain from "../components/turnover/TurnoverExplain";
import ForeignExplain from "../components/foreign/ForeignExplain";
import ComplianceExplain from "../components/kpi/ComplianceExplain";
import { KPI_FROM, errText, kpiOpenMonth, monthLabel, prevMonth, scoreOf, sortRows, todayISO, useSort } from "../components/kpi/kpiUtil";
import MyKpi from "../components/kpi/MyKpi";

const TAB_KEYS = ["board", "concerns", "turnover", "foreign", "compliance", "audit"];

// A link that opens this page on one tab and one MONTH (utils/scopeLinks.js
// `leadersKpiLink` — «Hisobotlar»'s turnover figures, 2026-11-20), on the shift
// and the brigadirs the figure was read over; none named means every one.
// Read by `useUrlScope`. A `?tab=` alone (the three retired routes) names no
// month and is left to the effect below.
const readLinkScope = (q) => {
  const month = q.get("month") || "";
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const tab = q.get("tab");
  return {
    ...(TAB_KEYS.includes(tab) ? { "lkpi.tab": tab } : {}),
    "lkpi.month": month,
    "lkpi.shift": shiftParam(q),
    "lkpi.brig": idsParam(q, "brig"),
  };
};

// The last calendar day of «YYYY-MM» — the register's `date_to`.
const lastDayOf = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

// Who sees what (2026-11-30, the operator): a LEADER only their own results —
// «Mening KPI», `components/kpi/MyKpi.jsx`; a BRIGADIR the board locked to
// their own unit; shift managers, top managers and admins every cell, and
// from a cell's opened row the page its leader sees (`?cell=`). A personal
// «see all» grant on the page widens a leader or a brigadir to the board. The
// server answers each the same way (`leaders_kpi.viewer`).
export default function LeadersKpi() {
  const { auth } = useAuth();
  const { seesAllOn, isLoading } = useCapabilities();
  const cell = new URLSearchParams(useLocation().search).get("cell");
  const lang = useLang().lang;
  if (auth?.role === "leader" && isLoading) {
    return (
      <Layout title={(TXT[lang] || TXT.uz).myTitle}>
        <div className="max-w-4xl mx-auto">
          <SkeletonBlock className="h-[38px] w-60 rounded-xl mb-4" />
          <SkeletonBlock className="h-[232px] w-full rounded-2xl" />
        </div>
      </Layout>
    );
  }
  if (auth?.role === "leader" && !seesAllOn("leaders-kpi")) return <MyKpi />;
  if (cell) return <MyKpi preview={cell} />;
  return <LeadersBoard />;
}

function LeadersBoard() {
  const { t, lang } = useLang();
  const T = TXT[lang] || TXT.uz;
  const TT = TXT_T[lang] || TXT_T.uz;
  const TF = TXT_F[lang] || TXT_F.uz;
  const { tl, tx } = useTranslit();
  const { auth } = useAuth();
  const { capPages, deniedPages, adminOn, seesAllOn } = useCapabilities();
  const isAdmin = auth?.role === "admin" || adminOn("leaders-kpi");
  // A brigadir reads their own unit — the server forces it; the filters say so.
  const unitLock = auth?.role === "supervisor" && !seesAllOn("leaders-kpi");
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { access } = usePageAccess();
  const mayConcerns = canAccessPage(auth?.role, "concerns", access, capPages, deniedPages);

  // Before the persisted filters below: a scope link writes them first.
  useUrlScope(readLinkScope);
  const [tab, setTab] = usePersistentState("lkpi.tab", "board");
  const [month, setMonth] = usePersistentState("lkpi.month", null);
  const [shift, setShift] = usePersistentState("lkpi.shift", null);
  const [brig, setBrig] = usePersistentState("lkpi.brig", []);
  const [q, setQ] = useState("");
  const [openKey, setOpenKey] = useState(null);     // a board row's dialog
  const [ex, setEx] = useState(null);               // {kind, key, item} — a KPI's own working
  const [detail, setDetail] = useState(null);       // one concern, opened from a cell's dialog
  const [rulesOpen, setRulesOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [sort, onSort] = useSort("lkpi.sortB", { key: "rank", dir: "asc" });

  // A deep link opens its tab once per mount (the /leaders rule): the three
  // retired pages redirect here with their own tab named.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current) return;
    deepLinked.current = true;
    const want = new URLSearchParams(window.location.search).get("tab");
    if (want && TAB_KEYS.includes(want)) setTab(want);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tabKey = TAB_KEYS.includes(tab) ? tab : "board";

  // «No previous months» (2026-11-30): a saved or linked month before the
  // first one opens on the month the page opens on.
  const ym = month && month >= KPI_FROM ? month : kpiOpenMonth();
  const mLabel = monthLabel(ym, t);
  const factorySection = useFactorySection();

  const base = useMemo(() => ({
    month: ym,
    ...(shift && !unitLock ? { shift } : {}),
    ...(brig?.length && !unitLock ? { managers: brig.join(",") } : {}),
  }), [ym, shift, brig, unitLock]);
  const params = useFactoryParams(base);

  const dataQ = useQuery({
    queryKey: ["leaders-kpi", params],
    queryFn: () => api.get("/api/leaders-kpi", { params }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const data = dataQ.data;
  const refetch = () => dataQ.refetch();

  // «Qayta hisoblash» (2026-11-11, `services/kpi_recalc.py`) — the ONE way
  // the figures are brought up to date: the Quality register, the Verifix
  // directory (and, on a past month, its computation) and the Verifix HR
  // journals, fetched again and every KPI recomputed. The page starts it
  // itself every time it opens or changes month (`/recalc/auto` — the server
  // skips it while one runs or when every source read well minutes ago), and
  // the toolbar button starts it on demand. Until it has finished the page
  // keeps showing the figures it has; then it asks for the board ONCE.
  // While anything runs — this run, or a nightly read the board reports —
  // only the run's STATE is polled: polling the board itself rebuilt every
  // KPI of the month 15 times a minute.
  const [watch, setWatch] = useState(null);   // {manual, since}: a run this tab is waiting on
  const recalcM = useMutation({
    mutationFn: ({ auto }) => api.post(`/api/leaders-kpi/recalc${auto ? "/auto" : ""}`, { month: ym }).then((r) => r.data),
    onSuccess: (r, { auto }) => {
      if (r?.running) setWatch((w) => ({ manual: !auto || !!w?.manual, since: w?.since ?? Date.now() }));
    },
    onError: async (e, { auto }) => { if (!auto) toast.error(fill(T.tRecalcFail, { e: await errText(e) })); },
  });
  useEffect(() => { recalcM.mutate({ auto: true }); }, [ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const boardReading = !!(data?.turnover?.read?.running || data?.compliance?.read?.running);
  const recalcQ = useQuery({
    queryKey: ["leaders-kpi-recalc"],
    queryFn: () => api.get("/api/leaders-kpi/recalc").then((r) => r.data),
    enabled: !!watch || boardReading,
    refetchInterval: 4000,
    staleTime: 0,
  });
  // The button turns only for a PRESS. The page's own run on open (and a
  // nightly read) stays silent: the figures on screen are swapped in place
  // when it ends — the page never looks like it is refreshing itself.
  const pressed = !!watch?.manual || (recalcM.isPending && recalcM.variables?.auto === false);
  useEffect(() => {
    const r = recalcQ.data;
    if (!r || r.running || (!watch && !boardReading)) return;
    // Only an answer newer than what it is compared with counts, so a state
    // left over from an earlier run never ends this one.
    if (recalcQ.dataUpdatedAt <= (watch?.since ?? dataQ.dataUpdatedAt)) return;
    const manual = !!watch?.manual;
    setWatch(null);
    qc.invalidateQueries({ queryKey: ["leaders-kpi"] });
    qc.invalidateQueries({ queryKey: ["cc-people"] });
    qc.invalidateQueries({ queryKey: ["quality"] });
    if (!manual) return;
    const steps = r.last?.steps || {};
    const failed = Object.entries(steps).filter(([, v]) => v && v.ok === false).map(([k]) => T.recalcSrc[k] || k);
    if (!failed.length) toast.success(T.tRecalcDone);
    else if (failed.length === Object.keys(steps).length) toast.error(fill(T.tRecalcFail, { e: failed.join(", ") }));
    else toast.warning(fill(T.tRecalcPartial, { src: failed.join(", ") }));
  }, [recalcQ.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // The board compares with the month before only from the month after the
  // first month the page offers (KPI_FROM — «no previous months», 2026-11-30),
  // and only where the two measured the same things (`comparable`).
  const prevYm = prevMonth(ym);
  const prevParams = useMemo(() => ({ ...params, month: prevYm }), [params, prevYm]);
  const prevQ = useQuery({
    queryKey: ["leaders-kpi", prevParams],
    queryFn: () => api.get("/api/leaders-kpi", { params: prevParams }).then((r) => r.data),
    enabled: tabKey === "board" && prevYm >= KPI_FROM && ["open", "ended"].includes(data?.state),
    staleTime: 10 * 60_000,
  });

  // A brigadir pick the narrowed list no longer offers is dropped — a filter
  // naming a value the page cannot show is worse than a reset.
  const brigOpts = useMemo(() => (data?.options?.brigadirs || [])
    .filter((b) => (shift == null || b.shift === shift) && (params.factory == null || b.factory_id === params.factory)),
  [data, shift, params.factory]);
  useEffect(() => {
    if (!data?.options || !brig?.length) return;
    const ok = new Set(brigOpts.map((b) => b.id));
    const kept = brig.filter((id) => ok.has(id));
    if (kept.length !== brig.length) setBrig(kept);
  }, [brigOpts]); // eslint-disable-line react-hooks/exhaustive-deps

  const brigName = (id) => tl((data?.options?.brigadirs || []).find((b) => b.id === id)?.name || `#${id}`);
  const shifts = data?.options?.shifts?.length ? data.options.shifts : [1, 2];
  const sections = unitLock ? [
    ...(factorySection ? [factorySection] : []),
    { key: "brig", icon: UserCog, label: T.fBrigadir, active: true, static: true, display: brigName(auth?.role_id) },
  ] : [
    ...(factorySection ? [factorySection] : []),
    {
      key: "shift", icon: Layers, label: T.fShift, active: shift != null,
      display: shift ? fill(T.shiftN, { n: shift }) : "", onClear: () => setShift(null),
      render: ({ close } = {}) => (
        <PickFilter
          opts={[{ value: "__all__", label: T.all }, ...shifts.map((s) => ({ value: s, label: fill(T.shiftN, { n: s }) }))]}
          value={shift ?? "__all__"} onChange={(v) => setShift(v === "__all__" ? null : Number(v))} close={close} />
      ),
    },
    {
      key: "brig", icon: UserCog, label: T.fBrigadir, active: brig.length > 0,
      display: brig.map(brigName).join(", "), onClear: () => setBrig([]),
      render: () => (
        <OptsFilter opts={brigOpts.map((b) => b.id)} sel={brig} onChange={setBrig} render={brigName} searchable
          note={shift != null ? `${fill(T.shiftN, { n: shift })} · ${brigOpts.length}` : null} />
      ),
    },
  ];

  // ── the board's rows: what the search leaves, in the picked order ──────────
  const needle = q.trim().toLowerCase();
  const has = (...vals) => !needle || vals.some((v) => v && String(v).toLowerCase().includes(needle));
  const nameBoth = (v) => [v, v ? tl(v) : null];
  const allRows = useMemo(() => data?.rows || [], [data]);
  const rows = useMemo(() => {
    const kept = allRows.filter((x) => has(x.code, ...nameBoth(x.owner), ...nameBoth(x.brigadir)));
    return sortRows(kept, sort, (x, k) => {
      switch (k) {
        case "rank": return x.rank;
        case "code": return x.code;
        case "owner": return tl(x.owner || "");
        case "brigadir": return tl(x.brigadir || "");
        case "total": return x.total;
        case "pct": return x.pct;
        default: return scoreOf(x, k);
      }
    });
  }, [allRows, needle, sort, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // The concerns register (the list behind the concerns tab and a cell's open
  // concerns) is asked for the same month and scope the board was scored
  // over: a shift pick narrows it to that shift's brigadirs.
  const listParams = useMemo(() => {
    const ids = brig.length ? brig : (shift != null ? brigOpts.map((b) => b.id) : []);
    return {
      date_from: `${ym}-01`, date_to: lastDayOf(ym),
      ...(params.factory != null ? { factory: params.factory } : {}),
      ...(ids.length ? { manager_id: ids } : {}),
    };
  }, [ym, params.factory, brig, shift, brigOpts]);

  // ── Excel ─────────────────────────────────────────────────────────────────
  const state = data?.state;
  const showMonth = !!data && ["open", "ended"].includes(state);
  const scopeText = [
    params.factory != null && factorySection?.display,
    shift && fill(T.shiftN, { n: shift }),
    unitLock ? brigName(auth?.role_id) : brig.length && brig.map(brigName).join(", "),
  ].filter(Boolean).join(" · ") || T.mScopeAll;
  const runExport = async () => {
    setExporting(true);
    try {
      const via = await exportXlsx("/api/leaders-kpi/export.xlsx", {
        body: {
          month: ym, factory: params.factory ?? null, shift: shift ?? null, managers: brig || [], lang,
          title: `${T.title} — ${mLabel}`,
          subtitle: state === "open"
            ? fill(T.lineOpen, { from: data.period?.from?.split("-").reverse().join("."), asOf: data.as_of?.split("-").reverse().join(".") })
            : fill(T.lineEnded, { from: data.period?.from?.split("-").reverse().join("."), to: data.period?.to?.split("-").reverse().join(".") }),
          filename: `${T.title} ${ym}`, caption: `📊 ${T.title} — ${mLabel}`,
          labels: { ...T.xl, kinds: TF.kinds, sources: TF.sources, qstatuses: TF.statuses, statuses: T.statuses },
          meta: [
            { label: T.mMonth, value: mLabel },
            { label: T.mState, value: ({ open: T.stOpen, ended: T.stEnded })[state] || "—" },
            { label: T.mScope, value: scopeText },
          ],
          order: rows.map((x) => x.key),
        },
        fallbackName: `leaders-kpi-${ym}.xlsx`,
      });
      toast.success(via === "download" ? T.tExportDl : T.tExportTg);
    } catch (e) {
      toast.error(fill(T.tExportFail, { e: await errText(e) }));
    } finally {
      setExporting(false);
    }
  };

  // ── the dialogs ───────────────────────────────────────────────────────────
  const openRow = openKey ? allRows.find((x) => x.key === openKey) : null;
  // A KPI's own working opens over the board's dialog (or from its tab): the
  // item is re-read from the live payload each render, so a refetch — a
  // Verifix read finishing — updates what the dialog says.
  const openExplain = (kind, item) => setEx({ kind, key: item.key, item });
  const exItem = useMemo(() => {
    if (!ex || !data) return null;
    if (ex.kind === "turnover") {
      const r = (data.turnover?.ranking || []).find((x) => x.key === ex.key);
      if (r) return r;
      const b = allRows.find((x) => x.key === ex.key) || ex.item;
      return { key: b.key, id: b.id, code: b.code, owner: b.owner, brigadir: b.brigadir, ...(b.turnover || {}) };
    }
    if (ex.kind === "foreign") {
      const r = (data.foreign?.ranking || []).find((x) => x.key === ex.key);
      if (r) return r;
      const b = allRows.find((x) => x.key === ex.key) || ex.item;
      return { key: b.key, id: b.id, code: b.code, owner: b.owner, brigadir: b.brigadir, ...(b.foreign || {}) };
    }
    if (ex.kind === "compliance") {
      const r = (data.compliance?.ranking || []).find((x) => x.key === ex.key);
      if (r) return r;
      const b = allRows.find((x) => x.key === ex.key) || ex.item;
      return { key: b.key, id: b.id, code: b.code, owner: b.owner, brigadir: b.brigadir, ...(b.compliance || {}) };
    }
    return allRows.find((x) => x.key === ex.key) || ex.item;
  }, [ex, data, allRows]);
  const exTitle = exItem ? `${exItem.code} · ${exItem.owner ? tl(exItem.owner) : "—"}` : "";
  const exSub = exItem ? [exItem.brigadir ? tl(exItem.brigadir) : "", mLabel].filter(Boolean).join(" · ") : "";

  // ── rendering ─────────────────────────────────────────────────────────────
  const toolbar = (
    <div className="flex items-center gap-2 mb-4 flex-wrap">
      <DateRangePicker month dateFrom={`${ym}-01`} dateTo={`${ym}-28`}
        setDateFrom={(iso) => setMonth(String(iso).slice(0, 7))} setDateTo={() => {}}
        min={`${KPI_FROM}-01`} max={todayISO()} triggerClassName="px-3 py-2 text-sm" />
      <FilterPanel sections={sections} />
      <SearchInput value={q} onChange={setQ} placeholder={T.search} className="flex-1 min-w-[160px] max-w-xs" />
      {/* The admins' alone (2026-11-30): it re-takes a closed month's frozen
          figures. The page's own run on open stays everyone's. */}
      {isAdmin && (
        <Button size="lg" variant="secondary" className="ml-auto" title={T.recalcHint} aria-label={T.recalc}
          icon={<RefreshCw size={15} className={pressed ? "animate-spin" : ""} />}
          // Disabled only under a PRESS: one made during the page's own run on
          // open is queued by the server and runs the moment that one ends
          // (2026-11-16 — presses under a disabled button were lost twice).
          disabled={pressed}
          onClick={() => recalcM.mutate({ auto: false })}>
          <span className="max-sm:hidden">{pressed ? T.recalcRunning : T.recalc}</span>
        </Button>
      )}
      <Button size="lg" variant="secondary" className={isAdmin ? undefined : "ml-auto"} icon={<FileSpreadsheet size={15} />}
        loading={exporting} disabled={!showMonth} onClick={runExport}>
        <span className="max-sm:hidden">{T.excel}</span>
      </Button>
    </div>
  );

  const monthEmpty = (
    <EmptyState icon={Trophy} title={state === "before" ? T.beforeTitle : mLabel}
      message={state === "before" ? T.before : T.future} showUploadLink={false} />
  );

  let body;
  if (dataQ.isLoading && !data) {
    body = (
      <>
        <SkeletonBlock className="h-[52px] w-full max-w-sm rounded-xl mb-4" />
        <SkeletonTable rows={8} cols={7} />
      </>
    );
  } else if (dataQ.isError && !data) {
    body = (
      <EmptyState tone="danger" icon={AlertTriangle} title={T.loadFailed} message={T.loadFailedMsg} showUploadLink={false}
        action={<Button variant="secondary" onClick={() => dataQ.refetch()}>{T.retry}</Button>} />
    );
  } else if (data) {
    const noMonth = state === "before" || state === "future";
    switch (tabKey) {
      case "concerns":
        body = noMonth ? monthEmpty : (
          <ConcernsTab T={T} t={t} tl={tl} data={data} rows={allRows} needle={needle} listParams={listParams}
            onOpenCell={(x) => openExplain("concerns", x)} mayConcerns={mayConcerns} />
        );
        break;
      case "turnover":
        body = (
          <TurnoverTab T={TT} TK={T} tl={tl} tx={tx} data={data} ym={ym} mLabel={mLabel} needle={needle}
            isAdmin={isAdmin} toast={toast} refetch={refetch} onExplain={openExplain} />
        );
        break;
      case "foreign":
        body = (
          <ForeignTab T={TF} TK={T} tl={tl} tx={tx} data={data} mLabel={mLabel} needle={needle} onExplain={openExplain} />
        );
        break;
      case "compliance":
        body = (
          <ComplianceTab T={T} tl={tl} tx={tx} data={data} ym={ym} mLabel={mLabel} needle={needle} onExplain={openExplain}
            isAdmin={isAdmin} refetch={refetch} />
        );
        break;
      case "audit":
        body = noMonth ? monthEmpty : (
          <AuditTab T={T} tl={tl} tx={tx} data={data} rows={allRows} needle={needle} onExplain={openExplain} />
        );
        break;
      default:
        body = noMonth ? monthEmpty : (
          <LeaderboardTab T={T} tl={tl} data={data} rows={rows} prev={prevQ.data} sort={sort} onSort={onSort}
            onOpen={(x) => setOpenKey(x.key)} onExplain={(kind, x) => openExplain(kind, x)}
            onRules={() => setRulesOpen(true)} onLeaderView={(x) => navigate(`/leaders-kpi?cell=${encodeURIComponent(x.key)}`)} />
        );
    }
  }

  return (
    <Layout title={T.title}>
      <div className="mb-3">
        <SegmentedToggle asTabs value={tabKey} onChange={setTab} ariaLabel={T.title}
          options={TAB_KEYS.map((k) => [k, T.tabs[k]])} />
      </div>
      {toolbar}
      {body}

      {openRow && data && (
        <CellKpiModal T={T} tl={tl} row={openRow} data={data} count={allRows.length}
          onClose={() => setOpenKey(null)} onExplain={openExplain} />
      )}
      {ex?.kind === "turnover" && exItem && data?.turnover && (
        <TurnoverExplain open onClose={() => setEx(null)} item={exItem} kind="cell" data={data.turnover}
          T={TT} tl={tl} tx={tx} title={exTitle} subtitle={exSub} zIndex={openRow ? 60 : undefined} />
      )}
      {ex?.kind === "foreign" && exItem && data?.foreign && (
        <ForeignExplain open onClose={() => setEx(null)} item={exItem} data={data.foreign}
          T={TF} tx={tx} title={exTitle} subtitle={exSub} zIndex={openRow ? 60 : undefined} />
      )}
      {ex?.kind === "compliance" && exItem && data?.compliance && (
        <ComplianceExplain open onClose={() => setEx(null)} item={exItem} data={data.compliance} ym={ym}
          T={T} tl={tl} tx={tx} title={exTitle} subtitle={exSub} zIndex={openRow ? 60 : undefined} />
      )}
      {ex?.kind === "audit" && exItem && data && (
        <AuditExplain open onClose={() => setEx(null)} item={exItem} data={data}
          T={T} tx={tx} title={exTitle} subtitle={exSub} zIndex={openRow ? 60 : undefined} />
      )}
      {ex?.kind === "concerns" && exItem && data && (
        <ConcernsCellModal T={T} tl={tl} row={exItem} data={data} listParams={listParams}
          zIndex={openRow ? 60 : undefined} onClose={() => setEx(null)} onOpenConcern={setDetail} />
      )}
      {detail && (
        <ConcernDetailModal T={T} t={t} tl={tl} detail={detail} zIndex={70} onClose={() => setDetail(null)}
          mayConcerns={mayConcerns} onOpenPage={(d) => navigate(`/concerns?open=${d.id}`)} />
      )}
      {rulesOpen && <KpiRulesModal open onClose={() => setRulesOpen(false)} data={data} T={T} />}
      {toast.node}
    </Layout>
  );
}
