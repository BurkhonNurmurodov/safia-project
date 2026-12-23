import { useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Clock, FileWarning, FolderKanban, KeyRound, RefreshCw, UserCheck, UserCog } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import SearchInput from "../components/ui/SearchInput";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { SectionHead } from "../components/ui/DataTable";
import { RankRow, SplitBar, SplitLegend } from "../components/ui/Meter";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import Road from "../components/kaizen/Road";
import ProjectList from "../components/kaizen/ProjectList";
import ProjectModal from "../components/kaizen/ProjectModal";
import { OUTCOMES, STOPPED, TYPE_COLOR, inTrouble, phaseKey, stateOf, useKaizenNames, viewOf } from "../components/kaizen/kaizenUtil";
import { CATEGORY_COLORS } from "../utils/chartPalette";
import { useAuth } from "../context/AuthContext";
import { fmtAt } from "./admin/VerifixParity";
import api from "../utils/api";
import { fill, useKaizenText } from "./kaizenPageText";

/**
 * «Kaizen loyihalari» — the Kaizen app's projects (safia-kaizen.uz), kept by
 * the platform and read as they judge themselves (services/kaizen_app.py,
 * docs/kaizen.md).
 *
 * Insight: every project walks its phases in order, and the person opening the
 * page needs to know which ones have stopped walking, on what, and with whom.
 * Concept: the road. Each project is a square standing at its phase in the
 * colour of its health; the list under it opens on the worst, and below it are
 * the artifacts most projects wait for and the people holding the stuck ones —
 * each a door back into the list.
 */
const VIEWS = ["active", "done", "stopped"];
const SCOPE = { type: [], iteration: [], shift: [], leader: [], tracker: [], owed: null };
const TOP = 8;

const count = (list) => {
  const m = new Map();
  for (const k of list) m.set(k, (m.get(k) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};

export default function Kaizen() {
  const T = useKaizenText();
  const { text, person } = useKaizenNames();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isAdmin = useAuth()?.auth?.role === "admin";
  const { show: toast, node: toastNode } = useToast();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.includes(params.get("v")) ? params.get("v") : "active";
  const [f, setF] = useState(SCOPE);
  const [state, setState] = useState(null);     // the verdict picked on the top card
  const [phase, setPhase] = useState(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const listRef = useRef(null);

  const snap = useQuery({ queryKey: ["kaizen-projects"], queryFn: () => api.get("/api/kaizen/projects").then((r) => r.data) });
  const refresh = useMutation({
    mutationFn: () => api.post("/api/kaizen/refresh").then((r) => r.data),
    onSuccess: (res) => { qc.setQueryData(["kaizen-projects"], res); toast(T.refreshed, "success"); },
    onError: () => { snap.refetch(); toast(T.readFail, "error"); },
  });

  const D = snap.data;
  const iterations = useMemo(() => Object.fromEntries((D?.iterations || []).map((i) => [`${i.id}`, i])), [D]);
  const projects = useMemo(() => D?.projects || [], [D]);
  const setView = (v) => {
    setParams((p) => { const n = new URLSearchParams(p); n.set("v", v); return n; }, { replace: true });
    setState(null); setPhase(null); setF((s) => ({ ...s, owed: null }));
  };
  const clearAll = () => { setF(SCOPE); setState(null); setPhase(null); setQ(""); };
  const toList = () => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  // ── the filters: what each project answers for a section, and its options ──
  const iterationName = (id) => { const i = iterations[id]; return i ? fill(T.iterationN, { type: T.type[i.type], n: i.number ?? "—" }) : id; };
  const read = {
    type: (p) => [p.type], iteration: (p) => (p.iteration_id ? [`${p.iteration_id}`] : []), shift: (p) => (p.shift ? [p.shift] : []),
    leader: (p) => (p.responsible ? [p.responsible.uz] : []), tracker: (p) => p.trackers.map((x) => x.uz),
  };
  const names = useMemo(() => {
    const m = {};
    for (const p of projects) for (const n of [p.responsible, ...p.trackers]) if (n) m[n.uz] = n;
    for (const p of projects) for (const o of p.owes) m[`owed:${o.name.uz}`] = o.name;
    return m;
  }, [projects]);
  const labelOf = {
    type: (k) => T.type[k] || k, iteration: iterationName, shift: (k) => fill(T.shiftN, { n: k.replace(/\D/g, "") }),
    leader: (k) => person(names[k]), tracker: (k) => person(names[k]),
  };
  const section = (key, icon, searchable = false) => {
    const opts = [...new Set(projects.flatMap(read[key]))].sort((a, b) => labelOf[key](a).localeCompare(labelOf[key](b)));
    return opts.length > 1 && {
      key, icon, label: T.f[key], active: f[key].length > 0, display: f[key].map(labelOf[key]).join(", "),
      onClear: () => setF((s) => ({ ...s, [key]: [] })),
      render: () => <OptsFilter searchable={searchable} opts={opts} sel={f[key]} labelOf={labelOf[key]} onChange={(v) => setF((s) => ({ ...s, [key]: v }))} />,
    };
  };
  const inView = projects.filter((p) => viewOf(p) === view);
  const owedNames = count(inView.flatMap((p) => [...new Set(p.owes.map((o) => o.name.uz))])).map(([k]) => k);
  const sections = [
    section("type", FolderKanban), section("iteration", CalendarRange), section("shift", Clock),
    section("leader", UserCog, true), section("tracker", UserCheck, true),
    view !== "stopped" && owedNames.length > 0 && {
      key: "owed", icon: FileWarning, label: T.f.owed, active: !!f.owed, display: f.owed ? text(names[`owed:${f.owed}`]) : "",
      onClear: () => setF((s) => ({ ...s, owed: null })),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={f.owed ?? "__all__"} onChange={(v) => setF((s) => ({ ...s, owed: v === "__all__" ? null : v }))}
          opts={[{ value: "__all__", label: T.all }, ...owedNames.map((k) => ({ value: k, label: text(names[`owed:${k}`]) }))]} />
      ),
    },
  ].filter(Boolean);

  // ── the rows: the view's projects under the filters, then the two picks ──
  const needle = q.trim().toLowerCase();
  const matches = (p, skip) => Object.keys(read).every((k) => k === skip || !f[k].length || read[k](p).some((v) => f[k].includes(v)))
    && (!needle || [p.title, p.responsible].some((o) => o && Object.values(o).some((s) => s?.toLowerCase().includes(needle))));
  const scoped = projects.filter((p) => matches(p));
  const base = scoped.filter((p) => viewOf(p) === view);
  const owing = f.owed ? base.filter((p) => p.owes.some((o) => o.name.uz === f.owed)) : base;
  const byState = state ? owing.filter((p) => stateOf(p) === state) : owing;
  const rows = phase ? byState.filter((p) => phaseKey(p) === phase) : byState;
  const filtered = !!(needle || state || phase || f.owed || Object.keys(read).some((k) => f[k].length));

  const picked = phase ? base.filter((p) => phaseKey(p) === phase) : base;
  const held = (state ? picked.filter((p) => stateOf(p) === state) : picked)
    .filter((p) => p.type !== "retail");      // Retail Improvement asks for no artifacts
  const blockers = count(held.flatMap((p) => [...new Set(p.owes.map((o) => o.name.uz))])).slice(0, TOP);
  // Both figures of a leader's row over one set, which their own pick never narrows.
  const led = view === "active" ? projects.filter((p) => p.responsible && viewOf(p) === view && matches(p, "leader")
    && (!state || stateOf(p) === state) && (!phase || phaseKey(p) === phase) && (!f.owed || p.owes.some((o) => o.name.uz === f.owed))) : [];
  const leaders = count(led.filter(inTrouble).map((p) => p.responsible.uz)).slice(0, TOP);
  const own = Object.fromEntries(count(led.map((p) => p.responsible.uz)));

  // Closed and stopped projects walk no road: one bar says how they ended.
  const parts = (view === "done" ? OUTCOMES.map((o) => ({ ...o, label: T.outcome[o.key] })) : STOPPED.map((s) => ({ ...s, label: T.status[s.key] })))
    .map((p) => ({ ...p, value: owing.filter((x) => stateOf(x) === p.key).length })).filter((p) => p.key !== "none" || p.value);

  let body = null;
  if (snap.isLoading) {
    body = <><SkeletonBlock className="h-[330px] rounded-2xl" /><SkeletonBlock className="h-96 rounded-2xl" /></>;
  } else if (snap.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => snap.refetch()}>{T.retry}</Button>} />;
  } else if (!D.read_at) {
    body = <EmptyState icon={KeyRound} title={T.noRead} message={isAdmin ? "" : T.noReadAsk} showUploadLink={false} height="h-72"
      action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/kaizen")}>{T.noReadAction}</Button>} />;
  }

  return (
    <Layout title={T.title}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPanel sections={sections} onClearAll={clearAll} />
          <SearchInput value={q} onChange={setQ} placeholder={T.search} className="w-60 max-sm:flex-1 max-sm:w-auto" />
          {D?.configured && (
            <Button size="lg" variant="secondary" className="ml-auto" loading={refresh.isPending} aria-label={T.refresh} title={T.refresh}
              onClick={() => refresh.mutate()} icon={<RefreshCw size={15} />}><span className="hidden sm:inline">{T.refresh}</span></Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <SegmentedToggle asTabs value={view} onChange={setView}
            options={VIEWS.map((v) => [v, D?.read_at ? `${T.view[v]} · ${scoped.filter((p) => viewOf(p) === v).length}` : T.view[v]])} />
          {D?.read_at && (
            <span className="text-xs" style={{ color: D.error ? "var(--status-warn)" : "var(--text-3)" }}>{fill(D.error ? T.stale : T.fresh, { at: fmtAt(D.read_at) })}</span>
          )}
        </div>

        {body ?? (
          <>
            {view === "active" ? (
              <Road T={T} all={base} forRoad={byState} forLegend={phase ? owing.filter((p) => phaseKey(p) === phase) : owing}
                health={state} onHealth={(k) => setState((s) => (s === k ? null : k))}
                phase={phase} onPhase={(n) => setPhase((s) => (s === n ? null : n))} />
            ) : (
              <section className="rounded-2xl px-4 sm:px-5 py-4 space-y-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SplitLegend size="lg" parts={parts} picked={state} onPick={(k) => setState((s) => (s === k ? null : k))} className="!gap-x-6" />
                <SplitBar parts={parts} height={12} />
              </section>
            )}

            <div ref={listRef} style={{ scrollMarginTop: 12 }}>
              <ProjectList rows={rows} view={view} filtered={filtered} onOpen={setOpen} onClear={clearAll} T={T}
                resetKey={JSON.stringify([view, f, state, phase, needle])} />
            </div>

            {view !== "stopped" && blockers.length > 0 && (
              <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SectionHead icon={FileWarning} color={CATEGORY_COLORS[8]} title={T.owedTitle} flush />
                <ul>
                  {blockers.map(([k, n]) => (
                    <RankRow key={k} stack label={text(names[`owed:${k}`])} title={text(names[`owed:${k}`])} value={(100 * n) / blockers[0][1]}
                      valueText={n} sub={fill(T.ofProjects, { n: held.length })} color={CATEGORY_COLORS[8]} pressed={f.owed === k}
                      onClick={() => { setF((s) => ({ ...s, owed: s.owed === k ? null : k })); toList(); }} />
                  ))}
                </ul>
              </section>
            )}

            {leaders.length > 0 && (
              <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SectionHead icon={UserCog} color={TYPE_COLOR["seasonal-production"]} title={T.leadersTitle} flush />
                <ul>
                  {leaders.map(([k, n]) => (
                    <RankRow key={k} stack label={person(names[k])} title={person(names[k])} value={(100 * n) / leaders[0][1]}
                      valueText={n} sub={fill(T.ofProjects, { n: own[k] })} color={TYPE_COLOR["seasonal-production"]}
                      pressed={f.leader.length === 1 && f.leader[0] === k}
                      onClick={() => { setF((s) => ({ ...s, leader: s.leader.length === 1 && s.leader[0] === k ? [] : [k] })); toList(); }} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      {open && <ProjectModal p={open} iteration={open.iteration_id ? iterationName(`${open.iteration_id}`) : null} onClose={() => setOpen(null)} T={T} />}
      {toastNode}
    </Layout>
  );
}
