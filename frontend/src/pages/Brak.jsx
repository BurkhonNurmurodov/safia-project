import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import {
  Compass, UserRound, Boxes, Tag, Gavel, Wallet, Scale, CircleDollarSign, Package,
  RotateCw, RefreshCw, AlertTriangle, Database, FileSpreadsheet, CircleHelp,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import DateRangePicker from "../components/ui/DateRangePicker";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import { useToast } from "../components/ui/Toast";
import { SkeletonCard, SkeletonChart, SkeletonBlock } from "../components/ui/Skeleton";
import BrakAnalysis from "../components/brak/BrakAnalysis";
import BrakRegister from "../components/brak/BrakRegister";
import BrakRecordModal from "../components/brak/BrakRecordModal";
import {
  useBT, useBrakFmt, fill, dm, dmy, scopeParams, DEC_KEYS, PAID_KEYS,
  COL_KEYS, COL_BY_KEY, DEFAULT_HIDDEN, COL_PREF_KEY, EXPORT_LABEL,
} from "../components/brak/brakUtil";
import { usePersistentState } from "../hooks/usePersistentState";
import { useUrlScope } from "../hooks/useUrlScope";
import { dayParam } from "../utils/scopeLinks";
import { useTranslit } from "../utils/transliterate";
import { cellLabel } from "../utils/cellName";
import { exportXlsx } from "../utils/exportXlsx";
import api from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { useCapabilities } from "../hooks/useCapabilities";

const NO_LIST = [];
const NO_SCOPE = { direction: NO_LIST, brigadir: NO_LIST, cell: NO_LIST, category: NO_LIST, decision: NO_LIST, paid: NO_LIST };
const NO_DRILL = { unusual: false, unpriced: false, product: null };
const NEWEST_FIRST = { key: "day", dir: "desc" };

// A link may name the period and the cells (`brakLink` — «Hisobotlar»' cost of
// defects, 2026-12-08): `from` + `to` (both, in order) and `cell` (Verifix
// codes, comma-separated; none = the whole sheet). Read once.
function linkScope(search) {
  const q = new URLSearchParams(search || "");
  const from = dayParam(q, "from"), to = dayParam(q, "to");
  if (!from || !to || from > to) return null;
  const cells = (q.get("cell") || "").split(",").map((c) => c.trim()).filter(Boolean);
  return { from, to, cells };
}

// «Brak hisoboti» (/brak) — the quality department's defect sheet («Отчет по
// браку»: one row per written-off product, filed through a Telegram form) as a
// page: what the defects of a period cost, what was done with the product, who
// paid, where it happens — and the register of the rows themselves. The server
// reads the sheet every two hours (services/brak_sync.py) and computes every
// figure (services/brak.py).
//
// Two views on ONE set of filters: «Tahlil» (GET /api/brak/summary) and
// «Ro'yxat» (GET /api/brak/records, paged on the server). The six scope
// filters narrow both; three more belong to the register alone — unusual
// quantity, not priced, one product — because they are what a figure of the
// analysis opens, and they leave with the reader when the analysis is opened
// again (a chip naming a narrowing the view cannot show is worse than none).
//
// With no period picked the SERVER chooses it (the month of the newest record).
export default function Brak() {
  const T = useBT();
  const F = useBrakFmt();
  const { tx } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { auth } = useAuth();
  const { capTabs } = useCapabilities();
  const location = useLocation();

  // A linked figure opens on «Tahlil», over its month and its cells; the link
  // leaves the address bar once read (`useUrlScope`, above every saved state).
  const [linked] = useState(() => linkScope(location.search));
  useUrlScope(() => (linked ? { brak_view: "an" } : null));
  const [view, setViewRaw] = usePersistentState("brak_view", "an");
  const [range, setRange] = useState(() => (linked ? { from: linked.from, to: linked.to } : null));
  const [f, setF] = useState(() => (linked?.cells.length ? { ...NO_SCOPE, cell: linked.cells } : NO_SCOPE));
  const [drill, setDrill] = useState(NO_DRILL);
  const [sort, setSort] = useState(NEWEST_FIRST);
  const [q, setQ] = useState("");
  const [record, setRecord] = useState(null);
  const [howOpen, setHowOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const setView = (v) => {
    if (v !== "rg") { setDrill(NO_DRILL); setQ(""); setSort(NEWEST_FIRST); }
    setViewRaw(v);
  };

  const reqParams = useMemo(() => scopeParams(range, f), [range, f]);
  const { data, isPending, isPlaceholderData, isError, refetch } = useQuery({
    queryKey: ["brak", "summary", reqParams],
    queryFn: () => api.get("/api/brak/summary", { params: reqParams }).then((r) => r.data),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  // ── the sheet read: while one runs, watch it land ─────────────────────────
  const running = !!data?.read?.running;
  const [watching, setWatching] = useState(false);
  const { data: readNow } = useQuery({
    queryKey: ["brak-read"],
    queryFn: () => api.get("/api/brak/read").then((r) => r.data),
    enabled: running || watching,
    refetchInterval: 4000,
  });
  const wasRunning = useRef(false);
  useEffect(() => {
    if (!readNow) return;
    if (readNow.running) { wasRunning.current = true; return; }
    if (wasRunning.current || watching) {
      wasRunning.current = false;
      setWatching(false);
      setRecord(null);            // a read replaces the rows: an open record is no longer one of them
      qc.invalidateQueries({ queryKey: ["brak"] });
      const last = readNow.last;
      if (last?.ok) toast.success(T.readDone);
      else if (last && last.ok === false) toast.error(fill(T.readFailedToast, { e: errText(last.error) }));
    }
  }, [readNow]); // eslint-disable-line react-hooks/exhaustive-deps

  async function startRead() {
    try {
      const { data: r } = await api.post("/api/brak/read");
      if (r.started) { toast.info(T.readStarted); setWatching(true); wasRunning.current = true; }
      else toast.info(T.readBusy);
      qc.invalidateQueries({ queryKey: ["brak-read"] });
    } catch (err) {
      toast.error(err?.response?.data?.detail?.code === "not_configured" ? T.notConfiguredTitle : T.loadError);
    }
  }

  // «no_columns: stamp, qty» → «ustunlar topilmadi — stamp, qty».
  function errText(e) {
    if (!e) return T.err.error;
    const [code, ...rest] = String(e).split(":");
    const tpl = T.err[code.trim()];
    return tpl ? fill(tpl, { d: rest.join(":").trim() }) : String(e);
  }

  // ── filters ───────────────────────────────────────────────────────────────
  const opt = data?.options;
  const withPicked = (list, picked) => [...picked.filter((v) => !list.includes(v)), ...list];
  const dirOpts = useMemo(() => withPicked((opt?.directions || NO_LIST).map((o) => o.value), f.direction), [opt, f.direction]);
  const brigOpts = useMemo(() => withPicked((opt?.brigadirs || NO_LIST).map((o) => o.value), f.brigadir), [opt, f.brigadir]);
  const catOpts = useMemo(() => withPicked((opt?.categories || NO_LIST).map((o) => o.value), f.category), [opt, f.category]);
  const decOpts = useMemo(() => withPicked((opt?.decisions || NO_LIST).map((o) => o.value), f.decision), [opt, f.decision]);
  const paidOpts = useMemo(() => withPicked((opt?.paid || NO_LIST).map((o) => o.value), f.paid), [opt, f.paid]);
  // A cell belongs to one brigadir: the picked brigadirs narrow the cells offered.
  const cellBrig = useMemo(() => new Map((opt?.cells || NO_LIST).map((c) => [c.value, c.brigadir || ""])), [opt]);
  const cellsUnder = (brigs) => (opt?.cells || NO_LIST)
    .filter((c) => !brigs.length || brigs.includes(c.brigadir || "")).map((c) => c.value);
  const cellOptsNarrow = useMemo(() => cellsUnder(f.brigadir), [opt, f.brigadir]); // eslint-disable-line react-hooks/exhaustive-deps
  const cellOpts = useMemo(() => withPicked(cellOptsNarrow, f.cell), [cellOptsNarrow, f.cell]);

  const setOne = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  // A cell pick the narrowed list no longer offers leaves with the brigadir change.
  const setBrigadir = (v) => setF((p) => {
    const offered = new Set(cellsUnder(v));
    return { ...p, brigadir: v, cell: v.length ? p.cell.filter((c) => offered.has(c)) : p.cell };
  });
  const brief = (sel, label) => (sel.length === 1 ? label(sel[0]) : sel.length ? fill(T.nSelected, { n: sel.length }) : "");
  const cellText = (c) => cellLabel(c, cellBrig.get(c) ? F.brig(cellBrig.get(c)) : "");
  const brigBrief = brief(f.brigadir, F.brig);

  const sections = [
    {
      key: "direction", icon: Compass, label: T.fDirection, group: T.grpScope,
      active: f.direction.length > 0, display: brief(f.direction, F.direction), onClear: () => setOne("direction")(NO_LIST),
      render: () => <OptsFilter opts={dirOpts} sel={f.direction} onChange={setOne("direction")} labelOf={F.direction} render={F.direction} />,
    },
    {
      key: "brigadir", icon: UserRound, label: T.fBrigadir, group: T.grpScope, pinned: true,
      active: f.brigadir.length > 0, display: brigBrief, onClear: () => setBrigadir(NO_LIST),
      render: () => <OptsFilter searchable opts={brigOpts} sel={f.brigadir} onChange={setBrigadir} labelOf={F.brig} render={F.brig} />,
    },
    {
      key: "cell", icon: Boxes, label: T.fCell, group: T.grpScope, pinned: true,
      active: f.cell.length > 0, display: brief(f.cell, (c) => c), onClear: () => setOne("cell")(NO_LIST),
      render: () => (
        <OptsFilter searchable opts={cellOpts} sel={f.cell} onChange={setOne("cell")} labelOf={cellText} render={cellText}
          note={f.brigadir.length ? fill(T.narrowedBy, { x: brigBrief, n: cellOptsNarrow.length }) : null}
          empty={f.brigadir.length ? (
            <div className="px-2 py-1 text-xs" style={{ color: "var(--text-3)" }}>
              <div>{T.cellsEmpty}</div>
              <button type="button" onClick={() => setBrigadir(NO_LIST)} className="mt-1 font-semibold underline underline-offset-2"
                style={{ color: "var(--brand-text)" }}>{T.clearBrigadir}</button>
            </div>
          ) : null} />
      ),
    },
    {
      key: "category", icon: Tag, label: T.fCategory, group: T.grpWhat, pinned: true,
      active: f.category.length > 0, display: brief(f.category, F.cause), onClear: () => setOne("category")(NO_LIST),
      render: () => <OptsFilter searchable opts={catOpts} sel={f.category} onChange={setOne("category")} labelOf={F.cause} render={F.cause} />,
    },
    {
      key: "decision", icon: Gavel, label: T.fDecision, group: T.grpWhat,
      active: f.decision.length > 0, display: brief(f.decision, F.dec), onClear: () => setOne("decision")(NO_LIST),
      render: () => <OptsFilter opts={decOpts} sel={f.decision} onChange={setOne("decision")} labelOf={F.dec} render={F.dec} />,
    },
    {
      key: "paid", icon: Wallet, label: T.fPaid, group: T.grpWhat,
      active: f.paid.length > 0, display: brief(f.paid, F.paid), onClear: () => setOne("paid")(NO_LIST),
      render: () => <OptsFilter opts={paidOpts} sel={f.paid} onChange={setOne("paid")} labelOf={F.paid} render={F.paid} />,
    },
    // The register's own three — what a figure of the analysis opens.
    ...(view === "rg" ? [
      {
        key: "qty", icon: Scale, label: T.fQty, group: T.grpList,
        active: drill.unusual, display: drill.unusual ? T.qtyUnusual : "", onClear: () => setDrill((d) => ({ ...d, unusual: false })),
        render: ({ close }) => (
          <PickFilter close={close} value={drill.unusual ? "unusual" : ""}
            opts={[{ value: "", label: T.all }, { value: "unusual", label: T.qtyUnusual }]}
            onChange={(v) => setDrill((d) => ({ ...d, unusual: v === "unusual" }))} />
        ),
      },
      {
        key: "price", icon: CircleDollarSign, label: T.fPrice, group: T.grpList,
        active: drill.unpriced, display: drill.unpriced ? T.priceNone : "", onClear: () => setDrill((d) => ({ ...d, unpriced: false })),
        render: ({ close }) => (
          <PickFilter close={close} value={drill.unpriced ? "none" : ""}
            opts={[{ value: "", label: T.all }, { value: "none", label: T.priceNone }]}
            onChange={(v) => setDrill((d) => ({ ...d, unpriced: v === "none" }))} />
        ),
      },
      {
        key: "product", icon: Package, label: T.fProduct, group: T.grpList,
        active: !!drill.product, display: drill.product ? tx(drill.product) : "", onClear: () => setDrill((d) => ({ ...d, product: null })),
        render: ({ close }) => {
          const names = (data?.products || NO_LIST).map((p) => p.name);
          const list = drill.product && !names.includes(drill.product) ? [drill.product, ...names] : names;
          return (
            <PickFilter searchable close={close} value={drill.product || ""}
              opts={[{ value: "", label: T.all }, ...list.map((n) => ({ value: n, label: tx(n) }))]}
              onChange={(v) => setDrill((d) => ({ ...d, product: v || null }))} />
          );
        },
      },
    ] : []),
  ];
  const narrowed = Object.values(f).some((v) => v.length) || drill.unusual || drill.unpriced || !!drill.product || !!q.trim();
  const clearPicks = () => { setF(NO_SCOPE); setDrill(NO_DRILL); setQ(""); };

  // A figure of the analysis opens the register on exactly its rows.
  const drillTo = (d) => {
    setF((p) => ({ ...p, ...(d.category ? { category: d.category } : null), ...(d.cell ? { cell: d.cell } : null) }));
    setDrill({ unusual: !!d.unusual, unpriced: !!d.unpriced, product: d.product ?? null });
    setSort(d.sort ? { key: d.sort, dir: "desc" } : NEWEST_FIRST);
    setQ("");
    setViewRaw("rg");
    document.querySelector("main")?.scrollTo?.({ top: 0 });
  };
  const onSort = (k) => setSort((s) => (s.key === k ? { key: k, dir: s.dir === "desc" ? "asc" : "desc" } : { key: k, dir: "desc" }));

  // ── the register's columns: per profile (/api/ui-prefs), mirrored by Excel ──
  const prefQ = useQuery({
    queryKey: ["ui-pref", COL_PREF_KEY],
    queryFn: () => api.get(`/api/ui-prefs/${COL_PREF_KEY}`).then((r) => r.data?.value),
    staleTime: Infinity,
  });
  const [colsLocal, setColsLocal] = useState(null);
  const colCfg = useMemo(() => {
    const saved = colsLocal ?? prefQ.data;
    const savedOrder = Array.isArray(saved?.order) ? saved.order.filter((k) => COL_KEYS.includes(k)) : [];
    const order = [...savedOrder, ...COL_KEYS.filter((k) => !savedOrder.includes(k))];
    const hidden = Array.isArray(saved?.hidden)
      ? saved.hidden.filter((k) => COL_KEYS.includes(k) && !COL_BY_KEY[k].locked) : DEFAULT_HIDDEN;
    return { order, hidden };
  }, [colsLocal, prefQ.data]);
  const saveCols = useMutation({ mutationFn: (value) => api.put(`/api/ui-prefs/${COL_PREF_KEY}`, { value }) });
  const onColsChange = (value) => {
    setColsLocal(value);
    qc.setQueryData(["ui-pref", COL_PREF_KEY], value);
    saveCols.mutate(value);
  };
  const visible = useMemo(() => {
    const hidden = new Set(colCfg.hidden);
    return colCfg.order.filter((k) => !hidden.has(k));
  }, [colCfg]);

  // The period in force: the reader's pick, else the one the server chose.
  const period = range ?? (data?.period ? { from: data.period.from, to: data.period.to } : null);
  const scope = useMemo(() => scopeParams(period, f), [period?.from, period?.to, f]); // eslint-disable-line react-hooks/exhaustive-deps

  async function doExport() {
    setBusy(true);
    try {
      const columns = visible.flatMap((k) => (COL_BY_KEY[k].exp || [k]).map((e) => ({
        key: e, label: T[EXPORT_LABEL[e] || COL_BY_KEY[e].label],
      })));
      const via = await exportXlsx("/api/brak/export.xlsx", {
        fallbackName: "brak.xlsx",
        body: {
          ...scope,
          product: drill.product, unusual: drill.unusual, unpriced: drill.unpriced, q: q.trim(),
          sort: sort.key, dir: sort.dir, columns, title: T.title,
          labels: {
            category: Object.fromEntries(catOpts.filter(Boolean).map((k) => [k, F.cause(k)])),
            decision: Object.fromEntries(DEC_KEYS.map((k) => [k, F.dec(k)])),
            paid_by: Object.fromEntries(PAID_KEYS.map((k) => [k, F.paid(k)])),
          },
        },
      });
      toast.success(via === "download" ? T.excelSaved : T.excelSent);
    } catch {
      toast.error(T.excelFail);
    } finally {
      setBusy(false);
    }
  }

  // ── what the page says about the data under it ────────────────────────────
  const read = data?.read;
  const ok = read?.ok;
  const last = read?.last;
  const stamp = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const reading = running || !!readNow?.running;
  const freshness = reading ? T.readRunning : ok?.finished_at ? fill(T.readAt, { at: stamp(ok.finished_at) }) : T.readNever;
  const failed = last && last.ok === false && last.finished_at;

  const isAdmin = !!data?.is_admin;           // the page's admin, by role or grant (the server's answer)
  // The sources live on the «data» admin tab, which this page's grant does not open.
  const maySources = auth?.role === "admin" || capTabs.includes("data");
  const notConfigured = data && !read?.configured;
  const neverRead = data && read?.configured && !ok && !data.data_to;
  const empty = data && !(data.total?.count > 0);
  const tabs = [["an", T.tabAn], ["rg", T.tabRg]];

  return (
    <Layout title={T.title}>
      <div className="mb-3">
        <SegmentedToggle asTabs value={view === "rg" ? "rg" : "an"} onChange={setView} options={tabs} ariaLabel={T.title} />
      </div>

      {/* ONE-ROW filter bar: the period inline, the scope in the panel, and on
          the right where the data comes from and what can be done with it. */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <DateRangePicker
          dateFrom={period?.from ?? null}
          dateTo={period?.to ?? null}
          setDateFrom={(v) => setRange((r) => ({ from: v, to: r?.to ?? period?.to ?? v }))}
          setDateTo={(v) => setRange((r) => ({ from: r?.from ?? period?.from ?? v, to: v }))}
          compactLabel triggerClassName="px-3 py-2 text-sm"
        />
        <FilterPanel sections={sections} chipsWrap="always" />
        <div className="flex-1" />
        <span className="text-[11px] whitespace-nowrap flex items-center gap-1.5" style={{ color: failed ? "var(--status-warn)" : "var(--text-3)" }}
          title={ok?.rows ? ok.rows.toLocaleString("ru-RU") : undefined}>
          <Database size={12} /> {freshness}
        </span>
        <Button size="lg" variant="ghost" onClick={() => setHowOpen(true)} aria-label={T.how} title={T.how}
          icon={<CircleHelp size={15} />}>
          <span className="max-2xl:hidden">{T.how}</span>
        </Button>
        <Button size="lg" variant="secondary" onClick={doExport} loading={busy} disabled={!data || notConfigured}
          aria-label={T.excel} title={T.excel}>
          <FileSpreadsheet size={15} />
        </Button>
        {isAdmin && (
          <Button size="lg" variant="secondary" onClick={startRead} loading={reading}
            disabled={!read?.configured} title={T.readNow} aria-label={T.readNow}>
            <RefreshCw size={14} />
          </Button>
        )}
      </div>

      {failed && (
        <div className="mb-4 flex items-start gap-2 rounded-xl px-3 py-2 text-xs"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--status-warn)", color: "var(--text-2)" }}>
          <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" style={{ color: "var(--status-warn)" }} />
          <span className="flex-1">
            {fill(T.readFailed, { at: stamp(last.finished_at), e: errText(last.error), ok: ok?.finished_at ? stamp(ok.finished_at) : "—" })}
          </span>
        </div>
      )}

      {isError && !data ? (
        <EmptyState tone="danger" title={T.loadError} message={T.loadErrorMsg} showUploadLink={false}
          action={<Button size="sm" variant="secondary" onClick={() => refetch()}><RotateCw size={12} /> {T.retry}</Button>} />
      ) : isPending || !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 lg:gap-4">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 lg:gap-4">
            <SkeletonChart className="h-80 xl:col-span-7" />
            <SkeletonChart className="h-80 xl:col-span-5" />
          </div>
          <SkeletonBlock className="h-64 rounded-2xl" />
        </div>
      ) : notConfigured ? (
        <EmptyState icon={Database} title={T.notConfiguredTitle}
          message={maySources ? T.notConfiguredAdmin : T.notConfiguredUser} showUploadLink={false}
          action={maySources ? <Button size="sm" variant="secondary" onClick={() => navigate("/panel/data")}>{T.openSources}</Button> : null} />
      ) : neverRead ? (
        <EmptyState icon={Database} title={reading ? T.readRunning : T.neverReadTitle} message={T.neverReadMsg} showUploadLink={false}
          action={isAdmin && !reading ? <Button size="sm" variant="secondary" onClick={startRead}><RefreshCw size={12} /> {T.readNow}</Button> : null} />
      ) : view === "rg" ? (
        <BrakRegister scope={scope} drill={drill} sort={sort} onSort={onSort} q={q} setQ={setQ}
          colCfg={colCfg} visible={visible} onColsChange={onColsChange}
          onOpenRecord={setRecord} onClear={clearPicks} />
      ) : empty ? (
        <EmptyState
          title={narrowed ? T.emptyFiltered : T.emptyTitle}
          message={data.data_from ? fill(T.emptyRange, { from: dmy(data.data_from), to: dmy(data.data_to) }) : ""}
          showUploadLink={false}
          action={narrowed ? <Button size="sm" variant="secondary" onClick={clearPicks}>{T.clearPicks}</Button> : null} />
      ) : (
        // Dimmed only while the figures on screen belong to the PREVIOUS filters.
        <div style={{ opacity: isPlaceholderData ? 0.6 : 1, transition: "opacity 150ms" }} aria-busy={isPlaceholderData}>
          <BrakAnalysis data={data} onDrill={drillTo} onOpenRecord={setRecord} />
        </div>
      )}

      {record && <BrakRecordModal record={record} onClose={() => setRecord(null)} />}
      {howOpen && (
        <Modal open onClose={() => setHowOpen(false)} title={T.how}
          subtitle={period ? `${dm(period.from)} – ${dmy(period.to)}` : undefined}
          footer={<Button variant="secondary" onClick={() => setHowOpen(false)}>{T.close}</Button>}>
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{T.howSum}</p>
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{T.howUnpriced}</p>
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{fill(T.howUnusual, { f: data?.unusual?.factor ?? 100 })}</p>
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{T.howPeriod}</p>
        </Modal>
      )}
      {toast.node}
    </Layout>
  );
}
