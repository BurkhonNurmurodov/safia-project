import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, CalendarRange, Clock, FileWarning, KeyRound, Milestone, RefreshCw, UserCheck, UserCog, Users } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { Meter, SplitBar, SplitLegend } from "../components/ui/Meter";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import HelpBoard from "../components/kaizen/HelpBoard";
import ProjectList from "../components/kaizen/ProjectList";
import ProjectModal from "../components/kaizen/ProjectModal";
import Analysis from "../components/kaizen/Analysis";
import { HEALTH, PHASE_COLOR, byTrouble, healthOf, lateDays, needsHelp, peopleOf, phaseKey, phaseNames, useKaizenNames, viewOf } from "../components/kaizen/kaizenUtil";
import StatTile from "../components/ui/StatTile";
import useIsMobile from "../hooks/useIsMobile";
import { useAuth } from "../context/AuthContext";
import { fmtAt } from "./admin/VerifixParity";
import api from "../utils/api";
import { fill, useKaizenText } from "./kaizenPageText";

/**
 * «Kaizen loyihalari» — the Kaizen app's projects (safia-kaizen.uz), kept by
 * the platform and read as they judge themselves (services/kaizen_app.py,
 * docs/kaizen.md).
 *
 * Insight: the reader is a manager OUTSIDE the project. Phases and artifacts
 * are the team's words; theirs are people and days — which projects are late
 * or sent back, by how much, and whose they are.
 * Concept: help first. The page opens on the projects that need a manager,
 * drawn large with their leader's face and the days late; everything that is
 * simply in work is a quiet list under them. The pictures of the whole
 * programme are «Tahlil»: every project iteration by iteration and who ran
 * them, then the ones in work by phase, by person and by missing artifact —
 * each row a door back into the list, an iteration a pick that narrows the page.
 */
const VIEWS = ["list", "analysis"];
const MANY = ["iteration", "shift", "supervisor", "leader", "tracker"];
const SCOPE = { iteration: [], shift: [], supervisor: [], leader: [], tracker: [], health: null, phase: null, owed: null };
const ALL = "__all__";

export default function Kaizen() {
  const T = useKaizenText();
  const { text, person } = useKaizenNames();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const phone = useIsMobile();
  const isAdmin = useAuth()?.auth?.role === "admin";
  const { show: toast, node: toastNode } = useToast();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.includes(params.get("v")) ? params.get("v") : "list";
  const [status, setStatus] = useState("active");
  const [f, setF] = useState(SCOPE);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);

  const snap = useQuery({ queryKey: ["kaizen-projects"], queryFn: () => api.get("/api/kaizen/projects").then((r) => r.data) });
  const refresh = useMutation({
    mutationFn: () => api.post("/api/kaizen/refresh").then((r) => r.data),
    onSuccess: (res) => { qc.setQueryData(["kaizen-projects"], res); toast(T.refreshed, "success"); },
    onError: () => { snap.refetch(); toast(T.readFail, "error"); },
  });

  const D = snap.data;
  const iterList = useMemo(() => [...(D?.iterations || [])].sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on))), [D]); // oldest first
  const iterations = useMemo(() => Object.fromEntries(iterList.map((i) => [`${i.id}`, i])), [iterList]);
  const projects = useMemo(() => D?.projects || [], [D]);
  const setView = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set("v", v); return n; }, { replace: true });
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const clearAll = () => { setF(SCOPE); setQ(""); };
  // A pick made on a tile, the board or «Tahlil» lands in the list of active
  // projects; a row of «Tahlil»'s grid counts EVERY project, so it lands
  // (`most`) on the status holding most of them — never on an empty «Jarayonda».
  const toList = (patch, most = false) => {
    const next = { ...f, ...patch };
    const size = (x) => projects.filter((p) => matches(p, next) && viewOf(p) === x).length;
    const st = most ? ["active", "done", "stopped"].reduce((a, b) => (size(b) > size(a) ? b : a)) : "active";
    setF(st === "active" ? next : { ...next, health: null, phase: null }); setStatus(st);
    if (view !== "list") setView("list");
    requestAnimationFrame(() => document.getElementById("kz-list")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const pickStatus = (s) => { setStatus(s); if (s !== "active") setF((x) => ({ ...x, health: null, phase: null })); };

  // ── the filters: what each project answers for a section, and its options ──
  const iterationName = (id) => { const i = iterations[id]; return i ? fill(T.iterationN, { year: i.starts_on?.slice(0, 4) || "—", n: i.number ?? "—" }) : id; };
  const read = {
    iteration: (p) => (p.iteration_id ? [`${p.iteration_id}`] : []), shift: (p) => (p.shift ? [p.shift] : []),
    supervisor: (p) => (p.supervisor ? [p.supervisor.uz] : []),
    leader: (p) => peopleOf(p.responsible).map((x) => x.uz), tracker: (p) => p.trackers.map((x) => x.uz),
  };
  const names = useMemo(() => {
    const m = {};
    for (const p of projects) for (const n of [...peopleOf(p.responsible), ...p.trackers, p.supervisor]) if (n) m[n.uz] = n;
    for (const p of projects) for (const o of p.owes) m[`owed:${o.name.uz}`] = o.name;
    return m;
  }, [projects]);
  const shiftName = (k) => fill(T.shiftN, { n: k.replace(/\D/g, "") });
  const labelOf = {
    iteration: iterationName, shift: shiftName,
    supervisor: (k) => person(names[k]), leader: (k) => person(names[k]), tracker: (k) => person(names[k]),
  };
  const phaseLabel = (k) => {
    const [road, n] = k.split(":");
    return `${road === "retail" ? `${T.type.retail} · ` : ""}${n}. ${phaseNames(road, T)[n - 1]}`;
  };
  const healthLabel = (k) => (k === "help" ? T.helpTitle : T.health[k]);

  const matches = (p, s = f, skip) => MANY.every((k) => k === skip || !s[k].length || read[k](p).some((v) => s[k].includes(v)));
  const scoped = projects.filter((p) => matches(p));
  const pool = projects.filter((p) => matches(p, f, "iteration")); // «Tahlil» compares the iterations whatever one is picked
  const live = scoped.filter((p) => p.status === "active");
  const help = live.filter(needsHelp).sort(byTrouble);

  const needle = q.trim().toLowerCase();
  // one rule for the list and for the counts on its status switch
  const listed = (p, st) => viewOf(p) === st
    && (st !== "active" || ((!f.health || (f.health === "help" ? needsHelp(p) : p.health === f.health)) && (!f.phase || phaseKey(p) === f.phase)))
    && (!f.owed || p.owes.some((o) => o.name.uz === f.owed))
    && (!needle || [p.title, p.responsible].some((o) => o && Object.values(o).some((x) => x?.toLowerCase().includes(needle))));
  const counts = Object.fromEntries(["active", "done", "stopped"].map((st) => [st, scoped.filter((p) => listed(p, st)).length]));
  const rows = scoped.filter((p) => listed(p, status));
  const filtered = !!(needle || f.health || f.phase || f.owed || MANY.some((k) => f[k].length));

  const many = (key, icon, searchable = false) => {
    const opts = [...new Set(projects.flatMap(read[key]))].sort((a, b) => labelOf[key](a).localeCompare(labelOf[key](b)));
    return opts.length > 1 && {
      key, icon, label: T.f[key], active: f[key].length > 0, display: f[key].map(labelOf[key]).join(", "), onClear: () => set(key, []),
      render: () => <OptsFilter searchable={searchable} opts={opts} sel={f[key]} labelOf={labelOf[key]} onChange={(v) => set(key, v)} />,
    };
  };
  const one = (key, icon, opts, labelFn, searchable = false) => opts.length > 0 && {
    key, icon, label: T.f[key], active: !!f[key], display: f[key] ? labelFn(f[key]) : "", onClear: () => set(key, null),
    render: ({ close } = {}) => (
      <PickFilter searchable={searchable} close={close} value={f[key] ?? ALL} onChange={(v) => (v === ALL ? set(key, null) : toList({ [key]: v }))}
        opts={[{ value: ALL, label: T.all }, ...opts.map((k) => ({ value: k, label: labelFn(k) }))]} />
    ),
  };
  const phaseOpts = [...new Set(live.map(phaseKey))].sort();
  const owedOpts = [...new Set(scoped.flatMap((p) => p.owes.map((o) => o.name.uz)))].sort((a, b) => text(names[`owed:${a}`]).localeCompare(text(names[`owed:${b}`])));
  const sections = [
    // on «Tahlil» the iterations card IS this filter: a chip appearing above it would push the pressed row from under the finger
    view !== "analysis" && many("iteration", CalendarRange), many("shift", Clock), many("supervisor", Users, true), many("leader", UserCog, true), many("tracker", UserCheck, true),
    one("health", Activity, ["help", ...HEALTH.map((h) => h.key)], healthLabel),
    one("phase", Milestone, phaseOpts, phaseLabel),
    one("owed", FileWarning, owedOpts, (k) => text(names[`owed:${k}`]), true),
  ].filter(Boolean);

  // ── the four figures: all that is in work, then the three a manager acts on ──
  const of = (k) => live.filter((p) => p.health === k);
  const stands = PHASE_COLOR.map((color, i) => ({ key: i, label: T.phase[i], value: live.filter((p) => p.phase === i + 1).length, color })).filter((x) => x.value);
  const longest = Math.max(0, ...of("overdue").map(lateDays));
  const back = of("needs attention");
  const why = (code) => back.filter((p) => p.reasons[0]?.code === code).length; // each project once, by the reason its row prints
  const tile = (k, sub) => {
    const n = of(k).length;
    return {
      label: T.health[k], value: n, sub: n ? sub : undefined, compact: phone, on: f.health === k,
      ink: n ? healthOf[k].ink : phone ? undefined : "var(--text-3)", dot: n ? healthOf[k].color : "var(--text-4)",
      onClick: () => (f.health === k ? set("health", null) : toList({ health: k })),
      children: <div className="pt-1"><Meter value={live.length ? (100 * n) / live.length : 0} color={healthOf[k].color} height={8} label={`${n} / ${live.length}`} /></div>,
    };
  };

  let body = null;
  if (snap.isLoading) {
    body = (
      <>
        <div className="grid grid-cols-3 xl:grid-cols-5 gap-3">{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className={`h-[96px] sm:h-[140px] rounded-2xl ${i ? "" : "col-span-3 xl:col-span-2"}`} />)}</div>
        <SkeletonBlock className="h-[260px] rounded-2xl" /><SkeletonBlock className="h-96 rounded-2xl" />
      </>
    );
  } else if (snap.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => snap.refetch()}>{T.retry}</Button>} />;
  } else if (!D.read_at) {
    body = <EmptyState icon={KeyRound} title={T.noRead} message={isAdmin ? "" : T.noReadAsk} showUploadLink={false} height="h-72"
      action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/kaizen")}>{T.noReadAction}</Button>} />;
  }

  return (
    <Layout title={T.title}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle asTabs value={view} onChange={setView} options={VIEWS.map((v) => [v, T.tabs[v]])} />
          <FilterPanel sections={sections} onClearAll={() => setF(SCOPE)} />
          {D?.read_at && (
            <span className={`ml-auto text-xs ${D.error ? "" : "max-md:hidden"}`} style={{ color: D.error ? "var(--status-warn)" : "var(--text-3)" }}>
              {fill(D.error ? T.stale : T.fresh, { at: fmtAt(D.read_at) })}
            </span>
          )}
          {D?.configured && (
            <Button size="lg" variant="secondary" className={D?.read_at && !(phone && !D.error) ? "" : "ml-auto"} loading={refresh.isPending} aria-label={T.refresh} title={T.refresh}
              onClick={() => refresh.mutate()} icon={<RefreshCw size={15} />}><span className="hidden xl:inline">{T.refresh}</span></Button>
          )}
        </div>

        {body ?? (view === "analysis" ? (
          <Analysis scoped={scoped} live={live} pool={pool} iterations={iterList} picked={f.iteration} iterationName={iterationName}
            T={T} names={names} shiftName={shiftName}
            onIteration={(id) => set("iteration", f.iteration.includes(id) ? f.iteration.filter((x) => x !== id) : [...f.iteration, id])}
            onPhase={(k) => toList({ phase: k })} onOwed={(k) => toList({ owed: k })}
            onWho={(by, k) => toList({ [by]: [k] })} onRan={(by, k) => toList({ [by]: [k] }, true)} />
        ) : (
          <>
            <div className="grid grid-cols-3 xl:grid-cols-5 gap-3">
              <div className="col-span-3 xl:col-span-2 grid">
                <StatTile label={T.tile.active} value={live.length}>
                  {stands.length > 0 && <div className="space-y-2.5 pt-1"><SplitBar parts={stands} height={8} /><SplitLegend parts={stands} /></div>}
                </StatTile>
              </div>
              <StatTile {...tile("overdue", longest > 0 ? fill(T.tile.longest, { n: longest }) : undefined)} />
              <StatTile {...tile("needs attention", [why("rework") && fill(T.tile.sentBack, { n: why("rework") }), why("earlier_phase") && fill(T.tile.earlier, { n: why("earlier_phase") })].filter(Boolean).join(" · "))} />
              <StatTile {...tile("ready")} />
            </div>

            <HelpBoard rows={help} onOpen={setOpen} onAll={() => toList({ health: "help" })} T={T} />

            <div id="kz-list" style={{ scrollMarginTop: 12 }}>
              <ProjectList rows={rows} status={status} onStatus={pickStatus} counts={counts} q={q} onQ={setQ} filtered={filtered}
                onOpen={setOpen} onClear={clearAll} T={T} resetKey={JSON.stringify([status, f, needle])} />
            </div>
          </>
        ))}
      </div>
      {open && <ProjectModal p={open} iteration={open.iteration_id ? iterationName(`${open.iteration_id}`) : null} onClose={() => setOpen(null)} T={T} />}
      {toastNode}
    </Layout>
  );
}
