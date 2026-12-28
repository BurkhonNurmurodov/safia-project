import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useNavigationType, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Clock, FileWarning, KeyRound, Milestone, RefreshCw, UserCheck, UserCog, Users } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import Button from "../components/ui/Button";
import BackButton from "../components/ui/BackButton";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import Dashboard from "../components/kaizen/Dashboard";
import { IterationHead, IterationIndex } from "../components/kaizen/Cycle";
import ProjectList from "../components/kaizen/ProjectList";
import ProjectModal from "../components/kaizen/ProjectModal";
import { HEALTH, KaizenPeople, peopleOf, phaseKey, phaseNames, useKaizenNames, viewOf, yearOf } from "../components/kaizen/kaizenUtil";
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
 * The page is laid out as the Kaizen app lays out its own two pages, so one
 * programme reads the same in both places:
 *   «Boshqaruv paneli»  (?v=panel, the default) — the standing of the whole
 *       programme: what is in work and how far along, what needs somebody,
 *       what is due, then the cycle iteration by iteration and who ran it.
 *   «Ishlab chiqarishni yaxshilash sikli»  (?v=cycle) — the iterations year by
 *       year; ?it=<id> opens one iteration's projects, ?it=all every project.
 * Only the Production Improvement Cycle's projects are served, so both views
 * count the same projects.
 */
const VIEWS = ["panel", "cycle"];
const MANY = ["shift", "supervisor", "leader", "tracker"];
const SCOPE = { shift: [], supervisor: [], leader: [], tracker: [], health: [], phase: null, owed: null };
const HELP = ["overdue", "needs attention"];
const NOBODY = {};
const ALL = "__all__";
// the filters, the search and the status switch belong to the list they were set on
const fresh = (at) => ({ at, f: SCOPE, q: "", status: "all" });

export default function Kaizen() {
  const T = useKaizenText();
  const { text, person } = useKaizenNames();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const phone = useIsMobile();
  const isAdmin = useAuth()?.auth?.role === "admin";
  const { show: toast, node: toastNode } = useToast();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.includes(params.get("v")) ? params.get("v") : "panel";
  const it = view === "cycle" ? params.get("it") : null; // an iteration's id, "all", or nothing — the iterations themselves
  const [held, setHeld] = useState(() => fresh(it));
  const [open, setOpen] = useState(null);
  const { f, q, status } = held.at === it ? held : fresh(it);
  const patch = (fn) => setHeld((h) => { const b = h.at === it ? h : fresh(it); return { ...b, ...fn(b) }; });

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
  const today = D?.today || new Date().toISOString().slice(0, 10);

  // ── where the reader is: a view, and inside the cycle an iteration ──
  const top = useRef(null);
  const here = `${view}|${it}`;
  const seen = useRef(here);
  const spots = useRef(new Map());   // where each view was left, for the way back
  const arrived = useNavigationType();
  const go = (v, at, how) => {
    spots.current.set(here, top.current?.closest("main")?.scrollTop || 0);
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      if (v === "panel") n.delete("v"); else n.set("v", v);
      if (at == null) n.delete("it"); else n.set("it", `${at}`);
      return n;
    }, how);
  };
  useEffect(() => {
    if (seen.current === here) return;
    seen.current = here;
    // <main> is the page's one scroller. A view opened by a press starts at its
    // top; the back returns to where its view was left — the row that was pressed.
    top.current?.closest("main")?.scrollTo({ top: arrived === "POP" ? spots.current.get(here) || 0 : 0 });
  }, [here, arrived]);
  // a door from the panel: the list it opens, already narrowed
  const openList = (at, scope = {}) => { setHeld({ ...fresh(`${at}`), f: { ...SCOPE, ...scope } }); go("cycle", at); };

  // ── the filters: what each project answers for a section, and its options ──
  const iterationName = (id) => { const i = iterations[id]; return i ? fill(T.iterationN, { year: yearOf(i), n: i.number ?? "—" }) : id; };
  const iterationShort = (p) => { const i = iterations[`${p.iteration_id}`]; return i ? `${yearOf(i)} · ${i.number ?? "—"}` : ""; };
  const read = {
    shift: (p) => (p.shift ? [p.shift] : []), supervisor: (p) => (p.supervisor ? [p.supervisor.uz] : []),
    leader: (p) => peopleOf(p.responsible).map((x) => x.uz), tracker: (p) => p.trackers.map((x) => x.uz),
  };
  const names = useMemo(() => {
    const m = {};
    for (const p of projects) for (const n of [...peopleOf(p.responsible), ...p.trackers, p.supervisor]) if (n) m[n.uz] = n;
    for (const p of projects) for (const o of p.owes) m[`owed:${o.name.uz}`] = o.name;
    return m;
  }, [projects]);
  const shiftName = (k) => fill(T.shiftN, { n: k.replace(/\D/g, "") });
  const labelOf = { shift: shiftName, supervisor: (k) => person(names[k]), leader: (k) => person(names[k]), tracker: (k) => person(names[k]) };
  const phaseLabel = (k) => {
    const [road, n] = k.split(":");
    return `${road === "retail" ? `${T.type.retail} · ` : ""}${n}. ${phaseNames(road, T)[n - 1]}`;
  };

  const iteration = it && it !== "all" ? iterations[it] : null;
  const inList = !it ? [] : it === "all" ? projects : projects.filter((p) => `${p.iteration_id}` === it);
  const scoped = inList.filter((p) => MANY.every((k) => !f[k].length || read[k](p).some((v) => f[k].includes(v))));
  const needle = q.trim().toLowerCase();
  // one rule for the list and for the counts on its status switch; a verdict is an active project's alone
  const listed = (p, st) => (st === "all" || viewOf(p) === st)
    && (!f.health.length || (p.status === "active" && f.health.includes(p.health)))
    && (!f.phase || phaseKey(p) === f.phase)
    && (!f.owed || p.owes.some((o) => o.name.uz === f.owed))
    && (!needle || [p.title, p.responsible, p.supervisor].some((o) => o && Object.values(o).some((x) => x?.toLowerCase().includes(needle))));
  const counts = Object.fromEntries(["all", "active", "done", "stopped"].map((st) => [st, scoped.filter((p) => listed(p, st)).length]));
  const rows = scoped.filter((p) => listed(p, status));
  const filtered = !!(needle || f.health.length || f.phase || f.owed || MANY.some((k) => f[k].length));

  const set = (k, v) => patch((b) => ({ f: { ...b.f, [k]: v } }));
  const many = (key, icon, searchable = false) => {
    const opts = [...new Set(inList.flatMap(read[key]))].sort((a, b) => labelOf[key](a).localeCompare(labelOf[key](b)));
    return (opts.length > 1 || f[key].length > 0) && {
      key, icon, label: T.f[key], active: f[key].length > 0, display: f[key].map(labelOf[key]).join(", "), onClear: () => set(key, []),
      render: () => <OptsFilter searchable={searchable} opts={opts} sel={f[key]} labelOf={labelOf[key]} onChange={(v) => set(key, v)} />,
    };
  };
  const one = (key, icon, opts, labelFn, searchable = false) => (opts.length > 0 || f[key]) && {
    key, icon, label: T.f[key], active: !!f[key], display: f[key] ? labelFn(f[key]) : "", onClear: () => set(key, null),
    render: ({ close } = {}) => (
      <PickFilter searchable={searchable} close={close} value={f[key] ?? ALL} onChange={(v) => set(key, v === ALL ? null : v)}
        opts={[{ value: ALL, label: T.all }, ...opts.map((k) => ({ value: k, label: labelFn(k) }))]} />
    ),
  };
  // a verdict is an active project's: the section stands only where the list has one in work
  const verdicts = HEALTH.map((h) => h.key).filter((k) => scoped.some((p) => p.status === "active" && p.health === k));
  const sections = !it ? [] : [
    many("shift", Clock), many("supervisor", Users, true), many("leader", UserCog, true), many("tracker", UserCheck, true),
    (verdicts.length > 0 || f.health.length > 0) && {
      key: "health", icon: Activity, label: T.f.health, active: f.health.length > 0, display: f.health.map((k) => T.health[k]).join(", "), onClear: () => set("health", []),
      render: () => <OptsFilter opts={[...new Set([...verdicts, ...f.health])]} sel={f.health} labelOf={(k) => T.health[k]} onChange={(v) => set("health", v)} />,
    },
    one("phase", Milestone, [...new Set(scoped.map(phaseKey))].sort(), phaseLabel),
    one("owed", FileWarning, [...new Set(scoped.flatMap((p) => p.owes.map((o) => o.name.uz)))].sort((a, b) => text(names[`owed:${a}`]).localeCompare(text(names[`owed:${b}`]))),
      (k) => text(names[`owed:${k}`]), true),
  ].filter(Boolean);

  let body = null;
  if (snap.isLoading) {
    body = (
      <>
        <div className="grid gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <SkeletonBlock className="h-[150px] xl:h-[244px] rounded-2xl" />
          <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-[96px] sm:h-[116px] rounded-2xl" />)}</div>
        </div>
        <SkeletonBlock className="h-[260px] rounded-2xl" /><SkeletonBlock className="h-96 rounded-2xl" />
      </>
    );
  } else if (snap.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => snap.refetch()}>{T.retry}</Button>} />;
  } else if (!D.read_at) {
    body = <EmptyState icon={KeyRound} title={T.noRead} message={isAdmin ? "" : T.noReadAsk} showUploadLink={false} height="h-72"
      action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/kaizen")}>{T.noReadAction}</Button>} />;
  } else if (it && it !== "all" && !iteration) {
    body = <EmptyState title={T.cycle.notFound} message="" showUploadLink={false} height="h-72"
      action={<Button size="lg" variant="secondary" onClick={() => go("cycle", null)}>{T.cycle.back}</Button>} />;
  }

  return (
    // who each named person is on the platform — their Verifix id, face and profile
    <KaizenPeople.Provider value={D?.people || NOBODY}>
    <Layout title={T.title}>
      {/* drilled into an iteration: the app bar's back returns to where the reader came from, a cold open to the iterations */}
      {it && <BackButton to="/kaizen?v=cycle" />}
      <div ref={top} className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle asTabs value={view} onChange={(v) => go(v, null, { replace: true })}
            options={VIEWS.map((v) => ({ value: v, label: phone && T.tabsShort[v] ? T.tabsShort[v] : T.tabs[v], title: T.tabs[v] }))} />
          {sections.length > 0 && <FilterPanel sections={sections} onClearAll={() => patch(() => ({ f: SCOPE }))} />}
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

        {body ?? (view === "panel" ? (
          <Dashboard projects={projects} iterations={iterList} today={today} names={names} shiftName={shiftName} iterationName={iterationName} T={T}
            onOpen={setOpen} onIteration={(id) => openList(id)} onRan={(by, k) => openList("all", { [by]: [k] })}
            onAttention={() => openList("all", { health: HELP })} />
        ) : !it ? (
          <IterationIndex iterations={iterList} projects={projects} today={today} onOpen={(id) => openList(id)} T={T} />
        ) : (
          <>
            <IterationHead iteration={iteration} list={scoped} today={today} T={T} />
            <ProjectList rows={rows} status={status} onStatus={(s) => patch(() => ({ status: s }))} counts={counts} q={q} onQ={(v) => patch(() => ({ q: v }))}
              filtered={filtered} iterationOf={it === "all" ? iterationShort : undefined} onOpen={setOpen}
              onClear={() => patch(() => ({ f: SCOPE, q: "" }))} T={T} resetKey={JSON.stringify([it, status, f, needle])} />
          </>
        ))}
      </div>
      {open && <ProjectModal p={open} iteration={open.iteration_id ? iterationName(`${open.iteration_id}`) : null} onClose={() => setOpen(null)} T={T} />}
      {toastNode}
    </Layout>
    </KaizenPeople.Provider>
  );
}
