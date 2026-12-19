import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, HelpCircle, KeyRound, UserCog, LayoutGrid, BadgeCheck, Layers } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import SearchInput from "../components/ui/SearchInput";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import KPICard from "../components/ui/KPICard";
import { Meter } from "../components/ui/Meter";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import Readiness from "../components/attestation/Readiness";
import Coaching from "../components/attestation/Coaching";
import Bench from "../components/attestation/Bench";
import PersonTests from "../components/attestation/PersonTests";
import { LEVELS, POSITIONS, share } from "../components/attestation/attestUtil";
import { useFactoryParams } from "../context/FactoryContext";
import { fmtAt } from "./admin/VerifixParity";
import api from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { useTranslit } from "../utils/transliterate";
import { fill, useAttestationT } from "./attestationText";

/**
 * «Attestatsiya» — learn.safiabakery.uz's attestation scores, kept by the
 * platform (services/attest_sync.py) and read per viewer
 * (services/attest_board.py, docs/attestation.md «The pages»).
 *
 * Insight: a score sheet says who passed; the person running people needs
 * to know who to sit down with this week and where the bench is thin.
 * Concept: exceptions first, and every number a door. The band on top reads
 * from «are we certified?» to «who needs help» and «which cells have nobody
 * ready» — the last two open their own view — and every view opens on its
 * exceptions: the people who failed, the hardest tests, the cells with no
 * successor. A failed section hands over the guide that teaches it.
 */

const VIEWS = ["ready", "help", "bench"];
const NO_F = { position: null, level: null, units: [], cells: [] };

export default function Attestation() {
  const T = useAttestationT();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isAdmin = useAuth()?.auth?.role === "admin";
  const { show: toast, node: toastNode } = useToast();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.includes(params.get("v")) ? params.get("v") : "ready";
  const setView = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set("v", v); return n; }, { replace: true });
  const [f, setF] = useState(() => {
    const cell = Number(params.get("cell"));
    return cell ? { ...NO_F, cells: [cell] } : NO_F;
  });
  const [section, setSection] = useState(null);
  const [q, setQ] = useState("");
  const [how, setHow] = useState(false);
  const [person, setPerson] = useState(null);

  const base = useMemo(() => ({ position: f.position, level: f.level, unit: f.units, cell: f.cells }), [f]);
  const query = useFactoryParams(base);
  const board = useQuery({
    queryKey: ["attestation-board", query],
    queryFn: () => api.get("/api/attestation/board", { params: query }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });
  const B = board.data;

  const refresh = useMutation({
    mutationFn: () => api.post("/api/attestation/refresh").then((r) => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["attestation-board"] });
      toast(fill(T.refreshed, { n: res?.good?.rows ?? 0 }), "success");
    },
    onError: (e) => toast(fill(T.readFail, { why: e?.response?.data?.detail?.message || e?.message || "" }), "error"),
  });

  // Brigadir → Yacheyka: the brigadir narrows the cells and says so; a cell
  // the narrowed list no longer offers is dropped.
  const opts = B?.options || { units: [], cells: [] };
  const unitName = (id) => tl(opts.units.find((u) => u.id === id)?.name || "—");
  const cellsIn = (units) => opts.cells.filter((c) => !units.length || units.includes(c.unit_id));
  const cellCode = (id) => opts.cells.find((c) => c.id === id)?.code || String(id);
  const setUnits = (units) => setF((s) => ({ ...s, units, cells: s.cells.filter((id) => cellsIn(units).some((c) => c.id === id)) }));
  const factorySection = useFactorySection();
  const pick = (key, label, icon, values, labelOf) => ({
    key, icon, label, group: T.grpWhat, active: f[key] != null, display: f[key] ? labelOf(f[key]) : "",
    onClear: () => setF((s) => ({ ...s, [key]: null })),
    render: ({ close } = {}) => (
      <PickFilter close={close} value={f[key] ?? "__all__"}
        opts={[{ value: "__all__", label: T.all }, ...values.map((v) => ({ value: v, label: labelOf(v) }))]}
        onChange={(v) => setF((s) => ({ ...s, [key]: v === "__all__" ? null : v }))} />
    ),
  });
  const cellOpts = cellsIn(f.units).map((c) => c.id);
  const sections = [
    factorySection && { ...factorySection, group: T.grpWhere },
    opts.units.length > 1 && {
      key: "units", icon: UserCog, label: T.fUnit, group: T.grpWhere, active: f.units.length > 0,
      display: f.units.map(unitName).join(", "), onClear: () => setUnits([]),
      render: () => <OptsFilter searchable opts={opts.units.map((u) => u.id)} sel={f.units} labelOf={unitName} onChange={setUnits} />,
    },
    opts.cells.length > 1 && {
      key: "cells", icon: LayoutGrid, label: T.fCell, group: T.grpWhere, active: f.cells.length > 0,
      display: f.cells.map(cellCode).join(", "), onClear: () => setF((s) => ({ ...s, cells: [] })),
      render: () => (
        <OptsFilter searchable opts={cellOpts} sel={f.cells} labelOf={cellCode}
          onChange={(cells) => setF((s) => ({ ...s, cells }))}
          note={f.units.length ? `${f.units.map(unitName).join(", ")} · ${cellOpts.length}` : null} />
      ),
    },
    pick("position", T.fPosition, BadgeCheck, POSITIONS, (v) => T.position[v] || v),
    pick("level", T.fLevel, Layers, LEVELS, (v) => T.level[v] || v),
  ].filter(Boolean);
  const clearAll = () => { setF(NO_F); setSection(null); setQ(""); };

  // ── the band: certified → first try → need help → cells with no bench ──
  const people = B?.people || [];
  const tested = people.filter((p) => p.state !== "none");
  const passedAll = tested.filter((p) => p.state === "pass").length;
  const needHelp = people.filter((p) => p.state === "fail").length;
  const secs = B?.sections || [];
  const took = secs.reduce((a, s) => a + s.took, 0);
  const first = secs.reduce((a, s) => a + s.first_try, 0);
  const bench = B?.bench || [];
  // a cell nobody in learn works in says nothing about its bench — out of both counts
  const benchKnown = bench.filter((b) => b.tested > 0);
  const noBench = benchKnown.filter((b) => b.ready.length === 0).length;
  const P = share(passedAll, tested.length);

  let body = null;
  if (board.isLoading) {
    body = <SkeletonBlock className="h-96 rounded-2xl" />;
  } else if (board.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => board.refetch()}>{T.retry}</Button>} />;
  } else if (!B.good) {
    body = (
      <EmptyState icon={KeyRound} title={T.noRead} message={isAdmin ? T.noReadMsg : T.noReadAsk}
        showUploadLink={false} height="h-72"
        action={isAdmin && (B.configured
          ? <Button size="lg" variant="primary" loading={refresh.isPending} onClick={() => refresh.mutate()}
            icon={<RefreshCw size={15} />}>{T.readNow}</Button>
          : <Button size="lg" variant="primary" onClick={() => navigate("/panel/attest")}>{T.noReadAction}</Button>)} />
    );
  }

  const shared = { B, T, q, setQ, onPerson: setPerson, onClearAll: clearAll };

  return (
    <Layout title={T.title}>
      <div className="space-y-3">
        {/* ── what every view reads: who and which tests ── */}
        <div className="flex flex-wrap items-center gap-2">
          <FilterPanel sections={sections} />
          <SearchInput value={q} onChange={setQ}
            placeholder={T.search} className="w-56 max-sm:flex-1 max-sm:w-auto" />
          {B?.can_refresh && (
            <Button size="lg" variant="secondary" className="ml-auto" loading={refresh.isPending} aria-label={T.refresh}
              title={T.refresh} disabled={!B?.configured} onClick={() => refresh.mutate()} icon={<RefreshCw size={15} />}>
              <span className="hidden sm:inline">{T.refresh}</span>
            </Button>
          )}
        </div>

        {!body && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KPICard size="lg" label={T.kPassed} value={tested.length ? `${P} %` : "—"}
              sub={fill(T.kPassedOf, { n: passedAll, of: tested.length })}>
              <Meter value={P} color="#22c55e" label={`${T.kPassed}: ${P} %`} />
            </KPICard>
            <KPICard label={T.kFirst} value={took ? `${share(first, took)} %` : "—"}
              sub={fill(T.kFirstOf, { n: first, of: took })}>
              <Meter value={share(first, took)} color="#3b82f6" label={`${T.kFirst}: ${share(first, took)} %`} />
            </KPICard>
            <KPICard label={T.kHelp} value={needHelp} unit={T.people} pressable onValueClick={() => setView("help")}
              valueColor={needHelp ? "var(--status-bad)" : undefined} sub={T.kHelpSub} />
            <KPICard label={T.kBench} value={noBench} unit={T.cells} pressable onValueClick={() => setView("bench")}
              valueColor={noBench ? "var(--status-warn)" : undefined} sub={fill(T.kBenchSub, { of: benchKnown.length })} />
          </div>
        )}

        {/* ── the view, then one quiet line: how fresh, how it is counted ── */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <SegmentedToggle asTabs value={view} onChange={setView}
            options={[["ready", T.vReady], ["help", T.vHelp], ["bench", T.vBench]]} />
          {/* below sm the line takes a row of its own under the tabs, never cut to «lear…» */}
          <div className="flex-1 min-w-0 text-xs truncate max-sm:order-last max-sm:basis-full" style={{ color: "var(--text-3)" }}>
            {B?.good?.at ? fill(T.fresh, { at: fmtAt(B.good.at) }) : " "}
          </div>
          <Button size="md" variant="ghost" onClick={() => setHow(true)} icon={<HelpCircle size={15} />}
            className="flex-shrink-0 ml-auto" aria-label={T.how}>
            <span className="hidden sm:inline">{T.how}</span>
          </Button>
        </div>

        {body ?? (view === "ready"
          ? <Readiness {...shared} section={section} setSection={setSection} />
          : view === "help"
            ? <Coaching {...shared} section={section} setSection={setSection} />
            : <Bench {...shared} onCell={(id) => { setF((s) => ({ ...s, cells: [id] })); setView("ready"); }} />)}
      </div>

      {person && <PersonTests who={person} onClose={() => setPerson(null)} T={T} />}
      {how && (
        <Modal open onClose={() => setHow(false)} title={T.howTitle} icon={HelpCircle}
          footer={<Button variant="secondary" onClick={() => setHow(false)}>{T.close}</Button>}>
          <dl className="space-y-4 text-sm">
            {T.howRows.map(([k, v]) => (
              <div key={k}>
                <dt className="font-semibold" style={{ color: "var(--text-1)" }}>{k}</dt>
                <dd className="mt-1 leading-relaxed" style={{ color: "var(--text-2)" }}>{v}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {toastNode}
    </Layout>
  );
}
