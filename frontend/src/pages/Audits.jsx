import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Factory, UserRound, ListTree, MessageSquareText, Flag, Camera, KeyRound, CloudDownload, Layers, UserCog, LayoutGrid, Plus } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import DateRangePicker, { localISO } from "../components/ui/DateRangePicker";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import AuditsRegister from "../components/audits/AuditsRegister";
import AuditsAnalysis from "../components/audits/AuditsAnalysis";
import AuditFines from "../components/audits/AuditFines";
import FineFormModal from "../components/audits/FineFormModal";
import { fmtAt } from "./admin/VerifixParity";
import { shopLabel } from "../components/audits/auditUtil";
import { cellLabel } from "../utils/cellName";
import { givenInitial } from "../utils/personName";
import api from "../utils/api";
import { dayParam } from "../utils/scopeLinks";
import { useAuth } from "../context/AuthContext";
import { useTranslit } from "../utils/transliterate";
import { useAuT, fill } from "./auditsText";

/**
 * «Auditlar» — the technical audits read from panel.safiabakery.uz
 * (docs/audits.md); KRU's are on «KRU auditlari» (/kru-audits) since 2026-12-16. Insight: whoever runs quality needs to see which
 * workshops keep losing points on which questions, to fix the recurring
 * causes — not to scroll a list of minuses. Concept: «Tahlil» opens on what
 * keeps failing (the weakest workshops, the most repeated questions), and every
 * bar opens «Ro'yxat» already filtered to it — from a pattern to its rows in
 * one click.
 *
 * KRU / Texnik audit are the page's view tabs, Ro'yxat / Tahlil sit beside
 * them on the same bar — one row, the kind and the view are both in the URL.
 *
 * «Jarimalar» (2026-11-30) is the technical kind's third view: a
 * technologist's fines off a cell's month. A fines writer who is no admin
 * of the page (the server's `rights`) sees the technical kind only and lands
 * there; its bar holds «+ Jarima» where the others hold «Yangilash».
 */

// KRU moved to a page of its own on 2026-12-16 («KRU auditlari», /kru-audits):
// a link still naming it lands there.
const KINDS = ["tech"];
const VIEWS = ["list", "analysis", "fines"];
const NO_FINE_FILTERS = { cell: [], author: [] };
const NO_FILTERS = { workshop: [], inspector: [], task: [], question: null, top: false, photo: null,
  shift: null, manager: [], cell: [] };

function monthStart() {
  const d = new Date();
  return localISO(new Date(d.getFullYear(), d.getMonth(), 1));
}

export default function Audits() {
  const T = useAuT();
  const { tx, tl } = useTranslit();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isAdmin = useAuth()?.auth?.role === "admin";
  const { show: toast, node: toastNode } = useToast();
  const [params, setParams] = useSearchParams();
  const [kindParam, viewParam] = [params.get("k"), params.get("v")];
  const setParam = (key, val) => setParams((p) => { const n = new URLSearchParams(p); n.set(key, val); return n; },
    { replace: true });

  useEffect(() => {
    if (kindParam === "kru") navigate(`/kru-audits${viewParam === "analysis" ? "?v=analysis" : ""}`, { replace: true });
  }, [kindParam, viewParam, navigate]);

  const today = localISO(new Date());
  // A link may open it on a span and one brigadir (`auditsLink` — «Smena
  // hisoboti»' «Audit · KRU», 2026-12-21): read once, as the first state.
  const linked = (() => {
    const a = dayParam(params, "from"), b = dayParam(params, "to");
    return a && b && a <= b ? [a, b] : null;
  })();
  const [dateFrom, setDateFrom] = useState(() => linked?.[0] || monthStart());
  const [dateTo, setDateTo] = useState(() => linked?.[1] || today);
  const [f, setF] = useState(() => {
    const id = Number(params.get("brig"));
    return Number.isInteger(id) && id > 0 ? { ...NO_FILTERS, manager: [id] } : NO_FILTERS;
  });
  const [q, setQ] = useState("");

  // The server says what this viewer may see: a technologist the technical
  // kind only, landing on «Jarimalar» (`rights`).
  const [lastRights, setLastRights] = useState(null);
  const rights = lastRights;
  const kinds = rights?.kinds || KINDS;
  const technologist = Boolean(rights?.write && !rights?.admin);
  const kind = kinds.includes(kindParam) ? kindParam : "tech";
  const view = VIEWS.includes(viewParam) && (viewParam !== "fines" || kind === "tech") ? viewParam
    : technologist ? "fines" : "list";
  const period = { kind, date_from: dateFrom, date_to: dateTo };

  const meta = useQuery({
    queryKey: ["audits-meta", kind, dateFrom, dateTo],
    queryFn: () => api.get("/api/audits/meta", { params: period }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });
  const M = meta.data;
  // Kept across a refetch of another kind (the key changes, the answer lands later).
  if (M?.rights && JSON.stringify(M.rights) !== JSON.stringify(lastRights)) setLastRights(M.rights);

  // «Jarimalar»: the period's fines, filtered on the page (a month holds few).
  const [ff, setFf] = useState(NO_FINE_FILTERS);
  const [form, setForm] = useState(null);   // null · {} a new fine · {fine} changing one
  const finesQ = useQuery({
    queryKey: ["audits-fines", dateFrom, dateTo],
    queryFn: () => api.get("/api/audits/fines", { params: { date_from: dateFrom, date_to: dateTo } }).then((r) => r.data),
    enabled: view === "fines",
    placeholderData: (prev) => prev,
  });
  const allFines = finesQ.data?.fines || [];
  const fines = allFines.filter((x) => (!ff.cell.length || ff.cell.includes(x.cell_id))
    && (!ff.author.length || ff.author.includes(x.author || "—")));
  const finesDone = (msg) => {
    setForm(null);
    qc.invalidateQueries({ queryKey: ["audits-fines"] });
    qc.invalidateQueries({ queryKey: ["audit-fine-cells"] });
    toast(msg, "success");
  };

  const refresh = useMutation({
    mutationFn: () => api.post("/api/audits/refresh", { date_from: dateFrom, date_to: dateTo }).then((r) => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["audits-meta"] });
      qc.invalidateQueries({ queryKey: ["audits-rows"] });
      qc.invalidateQueries({ queryKey: ["audits-analysis"] });
      if (res.results) {
        const ok = res.results.filter((r) => r.ok);
        const bad = res.results.filter((r) => !r.ok);
        const months = new Set(ok.map((r) => r.month)).size;
        if (bad.length) {
          toast(`${fill(T.refreshed, { n: months })} · ${fill(T.refreshPart, { months: [...new Set(bad.map((r) => r.month))].join(", ") })}`,
            "warning");
        } else {
          toast(fill(T.refreshed, { n: months }), "success");
        }
      } else {
        toast(T.err[res.code] || T.err.other, "error");
      }
    },
    onError: (e) => toast(e?.response?.data?.detail || T.err.other, "error"),
  });

  // Switching the audit kind keeps the period, drops the record filters:
  // a KRU workshop list is not the technical audit's.
  const switchKind = (k) => { setF(NO_FILTERS); setQ(""); setParam("k", k); };
  const openRegister = (patch) => { setF({ ...NO_FILTERS, ...patch }); setQ(""); setParam("v", "list"); };

  const facets = M?.facets || { workshop: [], inspector: [], task: [], cells: [] };
  const opts = (key) => facets[key].map((x) => x.value);

  // Shift → Brigadir → Cell: the panel's workshops are our cells (by code) —
  // a room on no cell answers to the brigadir its name carries, so the
  // brigadirs come from the server whole. Each level narrows the one below it;
  // a pick the narrowed list no longer offers is dropped.
  const cells = facets.cells || [];
  const brigList = facets.brigadirs || [];
  const inShift = (c, s) => s.shift == null || c.shift === s.shift;
  const inBrig = (c, s) => !s.manager.length || s.manager.includes(c.manager_id);
  const narrow = (s) => {
    const manager = s.manager.filter((id) => brigList.some((b) => b.id === id && inShift(b, s)));
    const t = { ...s, manager };
    return { ...t, cell: s.cell.filter((k) => cells.some((c) => c.key === k && inShift(c, t) && inBrig(c, t))) };
  };
  const shifts = [...new Set(brigList.map((b) => b.shift).filter((n) => n === 1 || n === 2))].sort();
  const brigs = brigList.filter((b) => inShift(b, f));
  // «Munisa A.» — the given name + the surname's initial (a brigadir is «Surname Name»);
  // the whole name stays for the search and on hover.
  const brigFull = (id) => tl(brigList.find((b) => b.id === id)?.name || "") || `#${id}`;
  const brigName = (id) => givenInitial(brigFull(id));
  const cellOpts = cells.filter((c) => inShift(c, f) && inBrig(c, f));
  const cellName = (k) => { const c = cells.find((x) => x.key === k); return c ? cellLabel(c.code, tl(c.leader || "")) : k; };
  const shiftNote = f.shift != null ? fill(T.shiftN, { n: f.shift }) : null;
  const cellNote = [shiftNote, f.manager.length === 1 ? brigName(f.manager[0]) : f.manager.length ? `${T.fBrigadir}: ${f.manager.length}` : null]
    .filter(Boolean).join(" · ");
  const multi = (key, label, icon, render) => ({
    key, icon, label, group: key === "task" ? T.grpWhat : T.grpWhere,
    active: f[key].length > 0,
    display: f[key].length === 1 ? render(f[key][0]) : f[key].length ? String(f[key].length) : "",
    onClear: () => setF((s) => ({ ...s, [key]: [] })),
    render: () => (
      <OptsFilter searchable opts={opts(key)} sel={f[key]} onChange={(v) => setF((s) => ({ ...s, [key]: v }))}
        labelOf={render} />
    ),
  });
  const sections = [
    {
      key: "shift", icon: Layers, label: T.fShift, group: T.grpWhere, active: f.shift != null,
      display: shiftNote || "", onClear: () => setF((s) => narrow({ ...s, shift: null })),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={f.shift ?? "__all__"}
          opts={[{ value: "__all__", label: T.all }, ...shifts.map((n) => ({ value: n, label: fill(T.shiftN, { n }) }))]}
          onChange={(v) => setF((s) => narrow({ ...s, shift: v === "__all__" ? null : Number(v) }))} />
      ),
    },
    {
      key: "manager", icon: UserCog, label: T.fBrigadir, group: T.grpWhere, active: f.manager.length > 0,
      display: f.manager.map(brigName).join(", "), onClear: () => setF((s) => narrow({ ...s, manager: [] })),
      // Listed by the name they read as («Munisa A.»), not by the surname.
      render: () => (
        <OptsFilter searchable opts={brigs.map((b) => b.id).sort((a, b) => brigName(a).localeCompare(brigName(b)))} sel={f.manager}
          labelOf={brigFull} render={brigName}
          onChange={(v) => setF((s) => narrow({ ...s, manager: v }))}
          note={shiftNote ? `${shiftNote} · ${brigs.length}` : null} />
      ),
    },
    {
      key: "cell", icon: LayoutGrid, label: T.fCell, group: T.grpWhere, active: f.cell.length > 0,
      display: f.cell.map(cellName).join(", "), onClear: () => setF((s) => ({ ...s, cell: [] })),
      render: () => (
        <OptsFilter searchable opts={cellOpts.map((c) => c.key)} sel={f.cell} labelOf={cellName}
          onChange={(v) => setF((s) => ({ ...s, cell: v }))}
          note={cellNote ? `${cellNote} · ${cellOpts.length}` : null} />
      ),
    },
    // A workshop the panel names by no cell of ours — reached only from a «Tahlil» bar.
    f.workshop.length > 0 && multi("workshop", T.fWorkshop, Factory, (v) => shopLabel(tx(v))),
    multi("inspector", T.fInspector, UserRound, (v) => tl(v)),
    multi("task", T.fTask, ListTree, (v) => tx(v)),
    f.question && {
      key: "question", icon: MessageSquareText, label: T.fQuestion, group: T.grpWhat, active: true,
      display: tx(f.question), onClear: () => setF((s) => ({ ...s, question: null })),
      render: () => <div className="px-3 py-2 text-sm max-w-xs" style={{ color: "var(--text-2)" }}>{tx(f.question)}</div>,
    },
    {
      key: "top", icon: Flag, label: T.fTop, group: T.grpWhat, active: f.top,
      display: f.top ? T.topOnly : "", onClear: () => setF((s) => ({ ...s, top: false })),
      render: () => (
        <div className="p-2">
          <SegmentedToggle fill value={f.top ? "top" : "all"} onChange={(v) => setF((s) => ({ ...s, top: v === "top" }))}
            options={[["all", T.topAll], ["top", T.topOnly]]} />
        </div>
      ),
    },
    {
      key: "photo", icon: Camera, label: T.fPhoto, group: T.grpWhat, active: Boolean(f.photo),
      display: f.photo === "yes" ? T.photoYes : f.photo === "no" ? T.photoNo : "",
      onClear: () => setF((s) => ({ ...s, photo: null })),
      render: () => (
        <div className="p-2">
          <SegmentedToggle fill value={f.photo || "all"} onChange={(v) => setF((s) => ({ ...s, photo: v === "all" ? null : v }))}
            options={[["all", T.topAll], ["yes", T.photoYes], ["no", T.photoNo]]} />
        </div>
      ),
    },
  ].filter(Boolean);

  // «Jarimalar» filters: the cells and the people that are in the period's fines.
  const fineCells = [...new Map(allFines.map((x) => [x.cell_id, x])).values()];
  const fineCellName = (id) => { const x = fineCells.find((c) => c.cell_id === id); return x ? cellLabel(x.code, tl(x.owner || "")) : `#${id}`; };
  const fineAuthors = [...new Set(allFines.map((x) => x.author || "—"))];
  const fineSections = [
    {
      key: "cell", icon: LayoutGrid, label: T.fCell, active: ff.cell.length > 0,
      display: ff.cell.map(fineCellName).join(", "), onClear: () => setFf((s) => ({ ...s, cell: [] })),
      render: () => (
        <OptsFilter searchable opts={fineCells.map((c) => c.cell_id)} sel={ff.cell} labelOf={fineCellName}
          onChange={(v) => setFf((s) => ({ ...s, cell: v }))} />
      ),
    },
    {
      key: "author", icon: UserRound, label: T.fines.fAuthor, active: ff.author.length > 0,
      display: ff.author.map((a) => tl(a)).join(", "), onClear: () => setFf((s) => ({ ...s, author: [] })),
      render: () => (
        <OptsFilter searchable opts={fineAuthors} sel={ff.author} labelOf={(a) => tl(a)}
          onChange={(v) => setFf((s) => ({ ...s, author: v }))} />
      ),
    },
  ];

  const cov = M?.coverage;
  const anyRead = cov && cov.months.length > cov.missing.length;
  const freshLine = useMemo(() => {
    const bits = [];
    if (cov?.read_at) bits.push(fill(T.fresh, { at: fmtAt(cov.read_at) }));
    bits.push(T.scope);
    return bits.join(" · ");
  }, [cov?.read_at, T]);

  let body = null;
  if (meta.isLoading) {
    body = <SkeletonBlock className="h-96 rounded-2xl" />;
  } else if (meta.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => meta.refetch()}>{T.retry}</Button>} />;
  } else if ((!M.configured || M.readable === false) && !anyRead) {
    body = (
      <EmptyState icon={KeyRound} title={T.noLoginTitle} message={isAdmin ? T.noLoginMsg : T.noLoginAsk}
        showUploadLink={false} height="h-72"
        action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/sdpanel")}>{T.noLoginAction}</Button>} />
    );
  } else if (M.refused && !anyRead) {
    body = (
      <EmptyState icon={KeyRound} tone="danger" title={T.refusedTitle} message={T.refusedMsg} showUploadLink={false}
        height="h-72"
        action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/sdpanel")}>{T.noLoginAction}</Button>} />
    );
  } else if (!anyRead) {
    body = (
      <EmptyState icon={CloudDownload} title={T.neverTitle} message={T.neverMsg} showUploadLink={false} height="h-72"
        action={<Button size="lg" variant="primary" loading={refresh.isPending} onClick={() => refresh.mutate()}
          icon={<RefreshCw size={15} />}>{T.neverAction}</Button>} />
    );
  }

  const clearAll = () => { setF(NO_FILTERS); setQ(""); };
  const finesView = view === "fines";

  return (
    <Layout title={T.title}>
      <div className="space-y-3">
        {/* ── one bar: the kind, the view, the period, the filters ─────── */}
        <div className="flex flex-wrap items-center gap-2">
          {kinds.length > 1 && (
            <SegmentedToggle asTabs value={kind} onChange={switchKind}
              options={[["tech", T.tech], ["kru", T.kru]].filter(([k]) => kinds.includes(k))} />
          )}
          <SegmentedToggle asTabs value={view} onChange={(v) => setParam("v", v)}
            options={[["list", T.list], ["analysis", T.analysis], ...(kind === "tech" ? [["fines", T.fines.tab]] : [])]} />
          <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} setDateFrom={setDateFrom} setDateTo={setDateTo}
            max={today} compactLabel triggerClassName="px-3 py-2 text-sm" />
          <FilterPanel sections={finesView ? fineSections : sections} />
          {finesView ? (rights?.write && (
            <Button size="lg" variant="primary" className="ml-auto" onClick={() => setForm({})} icon={<Plus size={15} />}>
              {T.fines.add}
            </Button>
          )) : (
            <Button size="lg" variant="secondary" className="ml-auto" loading={refresh.isPending}
              disabled={!M?.configured} onClick={() => refresh.mutate()} icon={<RefreshCw size={15} />}>
              {T.refresh}
            </Button>
          )}
        </div>
        {/* Always present, so nothing below it moves when it changes. */}
        <div className="text-xs min-h-[16px] truncate" style={{ color: "var(--text-3)" }} title={freshLine}>
          {M && !body && !finesView ? freshLine : " "}
          {!finesView && cov?.missing?.length > 0 && anyRead && (
            <span style={{ color: "var(--status-warn)" }}>{" · "}{fill(T.notRead, { months: cov.missing.join(", ") })}</span>
          )}
        </div>

        {finesView && !meta.isLoading && !meta.isError
          // A fine stands without an audit, so this view never waits on the panel.
          ? <AuditFines data={finesQ.data} isLoading={finesQ.isLoading} isError={finesQ.isError} refetch={finesQ.refetch}
              rows={fines} filtered={ff.cell.length > 0 || ff.author.length > 0}
              onClearAll={() => setFf(NO_FINE_FILTERS)} onAdd={() => setForm({})}
              onEdit={(fine) => setForm({ fine })} onDeleted={finesDone} T={T} />
          : body ?? (view === "list"
            ? <AuditsRegister period={period} f={f} q={q} setQ={setQ} T={T} onClearAll={clearAll} />
            : <AuditsAnalysis period={period} f={f} T={T} onOpen={openRegister} onClearAll={clearAll} />)}
      </div>
      {form && rights?.write && (
        <FineFormModal fine={form.fine} rights={rights} T={T} onClose={() => setForm(null)} onSaved={finesDone} />
      )}
      {toastNode}
    </Layout>
  );
}
