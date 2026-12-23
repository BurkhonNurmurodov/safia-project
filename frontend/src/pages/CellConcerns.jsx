// «Yacheyka havotirlari» — the page a WORKER types into.
//
// A PC stands on each production cell with its LEADER's profile open here, and
// the cell's workers write their concerns straight into the platform, replacing
// the per-cell Google sheets. Three tabs, and the ENTRY tab is the default one:
// the page's most frequent user is a worker who walks up to it, not the leader
// who reads it afterwards.
//
// Rows live in leader_concerns at level="leader" (see backend
// routers/cell_concerns.py), so every action here is the ordinary concerns
// machinery reached under this page's grant:
//   status / text  → PUT    /api/concerns/{id}
//   uplift         → POST   /api/concerns/{id}/escalate  (direction "up")
//   thread         → CommentsModal on /api/concerns/{id}/comments
//   delete         → DELETE /api/concerns/{id}
// Uplifting moves the level, which is what makes the row LEAVE this page — it
// belongs to the brigadir on /concerns from that moment (the operator's ruling,
// 2026-09-04). Nothing here re-implements any of it.
import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import {
  MessageSquarePlus, ListChecks, ChartNoAxesColumn, Check, AlertTriangle,
  Trash2, ArrowUp, Loader2, Inbox, UserRound, CircleDot, Clock, CheckCheck,
  Users, LayoutGrid, TrendingUp, Info, Layers, Tag, MessageSquare, Pencil, ChevronDown,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import DateRangePicker, { localISO, ALL_TIME_FROM } from "../components/ui/DateRangePicker";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useFactory, inFactory } from "../context/FactoryContext";
import { useTranslit } from "../utils/transliterate";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Button from "../components/ui/Button";
import Field from "../components/ui/FormField";
import SearchInput from "../components/ui/SearchInput";
import StyledSelect from "../components/ui/StyledSelect";
import TableCard, { Th, SectionHead } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import usePaged from "../hooks/usePaged";
import CommentsModal, { CommentsButton } from "../components/ui/CommentsModal";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import { SkeletonBlock } from "../components/ui/Skeleton";
import EmptyState from "../components/ui/EmptyState";
import CellLink from "../components/ui/CellLink";
import { useToast } from "../components/ui/Toast";
import api from "../utils/api";
import { useLang } from "../context/LangContext";
import { usePersistentState } from "../hooks/usePersistentState";
import { CATEGORIES, CATEGORY_COLOR, CATEGORY_ICON } from "../utils/concernCategories";
// A cell is its CODE; where a code alone is too thin the second fact is its
// LEADER — never the workshop name (utils/cellName.js).
import { cellLabel } from "../utils/cellName";
import useIsMobile from "../hooks/useIsMobile";
import useLeaderPhone from "../hooks/useLeaderPhone";
import useElementWidth from "../hooks/useElementWidth";
// The phone-only words and THE date a phone prints here (2026-11-20).
import { phoneText, phoneDay } from "./concernsPhoneText";

// Traffic light, the platform's own semantics: "not started" is GREY (it is not
// a fault), doing is amber, done is green. Red is reserved for OVERDUE, which
// is a FLAG on an open row and never a fourth bucket — pulling overdue rows out
// of their status is how a board of twelve overdue «todo» rows prints «todo: 0».
const ST = {
  todo:  { color: "#94a3b8", icon: CircleDot },
  doing: { color: "#eab308", icon: Clock },
  done:  { color: "#22c55e", icon: CheckCheck },
};
const STATUSES = ["todo", "doing", "done"];
// The worker no longer picks a deadline (2026-09-23): the LEADER sets one when
// they take the concern into work, in the detail modal — the /concerns rule.
const MAX_DEADLINE_DAYS = 365;   // twin of concerns.MAX_DEADLINE_DAYS
const RESET_AFTER_MS = 15000;

// Above this many cells the tile grid stops being an affordance and becomes an
// obstacle: the register holds 108 cells, and rendering them as tiles pushed the
// rest of the form two and a half screens down for anyone who is not a single
// leader. Past the threshold the picker becomes the platform's own searchable
// dropdown instead.
//
// The switch is on COUNT, not on ROLE. A leader who happens to own twenty cells
// has exactly the same problem as an admin who can see every one of them, and a
// role test would leave that leader scrolling while claiming to have fixed it.
const MANY_CELLS = 8;

// LangContext's t() takes a KEY and nothing else — there is no interpolation in
// it, so a second argument is silently dropped and the placeholder renders
// literally ("{n} kun", which is exactly what shipped). The codebase's idiom is
// t(key).replace("{n}", v); with fifteen parameterised strings on this page
// that is fifteen chains to get wrong, so this does it in one place.
const tp = (t, key, params) =>
  Object.entries(params).reduce(
    (out, [k, v]) => out.split(`{${k}}`).join(String(v)),
    t(key),
  );

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Still open and past its due day — `due_date` is resolved by the server
// (routers/concerns._due), which knows the deadline counts from the day the
// leader took the concern into work. The due day itself is not yet overdue.
const isOverdue = (r) =>
  r.status !== "done" && !!r.due_date && r.due_date < localISO(new Date());
const plusDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return localISO(d);
};

const initials = (n) =>
  String(n || "").trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase();

export default function CellConcerns() {
  const { t, lang } = useLang();
  // Below md (2026-11-20, the leader-phone redesign) the register is a list of
  // cards, the dialog a bottom sheet with nothing said twice, and no note
  // explains the page. md and up is exactly what it was.
  const phone = useIsMobile(768);
  const leaderPhone = useLeaderPhone();
  const P = phoneText(lang);
  const qc = useQueryClient();
  // position="bottom" — this page is a dense editing surface, and a toast at
  // the top would sit behind the entry form the worker is looking at.
  const { show, node: toastNode } = useToast({ position: "bottom" });
  const { tl } = useTranslit();
  const { factory } = useFactory();
  const factorySection = useFactorySection();

  const [tab, setTab] = usePersistentState("cellConcerns.tab", "write");
  // A link may name the tab — `?tab=register|write|analysis` («Bugun»'s «open
  // worker concerns» row opens the register). Read when the page opens and
  // whenever the address's query changes, before the first paint; otherwise
  // the remembered tab stands, and a tap on another tab is never undone.
  const { search } = useLocation();
  useLayoutEffect(() => {
    const want = new URLSearchParams(search).get("tab");
    if (want === "write" || want === "register" || want === "analysis") setTab(want);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  // The period is remembered for the DAY it was picked, never longer: kept
  // forever, a range picked once hid every concern filed after it (the page
  // opened on October in mid-November and said nothing). A new day starts on
  // «Barcha vaqt», so no open concern is ever out of sight.
  const today = localISO(new Date());
  const [period, setPeriod] = usePersistentState("cellConcerns.period", null);
  const kept = period?.on === today;
  const dateFrom = kept ? period.from : ALL_TIME_FROM;
  const dateTo = kept ? period.to : today;
  const setRange = (patch) => setPeriod((p) => ({
    ...(p?.on === today ? p : { from: ALL_TIME_FROM, to: today }), ...patch, on: today,
  }));
  const [fShift, setFShift] = usePersistentState("cellConcerns.shift", null);
  const [fSup, setFSup] = usePersistentState("cellConcerns.sup", "");
  const [fCell, setFCell] = usePersistentState("cellConcerns.cell", "");
  const [fCat, setFCat] = usePersistentState("cellConcerns.cat", "");
  // «What still needs someone?» is the register's question, so it opens on the
  // open concerns. Register-only: «Tahlil» splits by status itself.
  const [view, setView] = usePersistentState("cellConcerns.view", "open");
  const [q, setQ] = usePersistentState("cellConcerns.q", "");

  const {
    data: meta, isLoading: metaLoading, isError: metaError,
    isFetching: metaFetching, refetch: refetchMeta,
  } = useQuery({
    queryKey: ["cell-concerns", "meta"],
    queryFn: () => api.get("/api/cell-concerns/meta").then((r) => r.data),
  });
  const cells = useMemo(() => meta?.cells || [], [meta]);

  // The org chain plant → shift → brigadir → cell, each level listing only what
  // the levels above leave. Shift and brigadir are for viewers whose scope spans
  // units; a brigadir or a leader only ever sees their own. A control the viewer
  // is not shown never filters (the picks live in localStorage, shared by every
  // profile in this browser).
  const chain = ["admin", "top-manager", "shift-manager"].includes(meta?.role);
  const { data: managers = [], isLoading: managersLoading } = useQuery({
    queryKey: ["brigadirs-list"],
    queryFn: () => api.get("/api/managers/all").then((r) => r.data),
    staleTime: 300_000,
    enabled: chain,
  });
  const ready = !metaLoading && !(chain && managersLoading);
  const shiftF = chain ? fShift : null;
  const chainCells = useMemo(() => {
    if (!chain) return cells;
    const unit = new Map(managers.map((m) => [m.manager_id, m]));
    return cells.filter((c) => {
      const u = unit.get(c.manager_id);
      return inFactory(factory, u?.factory_id) && (!shiftF || u?.shift === shiftF);
    });
  }, [cells, chain, managers, factory, shiftF]);
  const supOpts = useMemo(() => {
    const seen = new Map();
    for (const c of chainCells) {
      if (c.manager_id != null && c.brigadir_name) seen.set(String(c.manager_id), tl(c.brigadir_name));
    }
    return [...seen].map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [chainCells, tl]);
  const supF = chain && supOpts.some((o) => o.value === fSup) ? fSup : "";
  // A leader's phone lists their cells by code alone — the name beside each
  // would be the reader's own (2026-11-20, the own-name rule).
  const cellOpts = useMemo(() => chainCells
    .filter((c) => !supF || String(c.manager_id) === supF)
    .map((c) => ({ value: c.code, label: cellLabel(c.code, leaderPhone ? "" : tl(c.leader_name || "")) })),
  [chainCells, supF, tl, leaderPhone]);
  const canCell = cells.length > 1;
  const cellF = canCell && cellOpts.some((o) => o.value === fCell) ? fCell : "";
  // A level above changed and a pick fell off its list: drop it — a control
  // naming a value the page cannot show is worse than a reset. Never while the
  // list is EMPTY (still loading), and never for a viewer who cannot see it.
  useEffect(() => {
    if (ready && chain && fSup && !supF && supOpts.length) setFSup("");
  }, [ready, chain, fSup, supF, supOpts.length, setFSup]);
  useEffect(() => {
    if (ready && canCell && fCell && !cellF && cellOpts.length) setFCell("");
  }, [ready, canCell, fCell, cellF, cellOpts.length, setFCell]);

  const params = useMemo(() => {
    const p = {};
    // «Barcha vaqt» and an open end send no bound: the trend then starts at the
    // first filing, not 2015, and a page left open past midnight still lists
    // the new day's concerns.
    if (dateFrom && dateFrom > ALL_TIME_FROM) p.date_from = dateFrom;
    if (dateTo && dateTo < today) p.date_to = dateTo;
    if (factory != null) p.factory = factory;
    if (shiftF) p.shift = shiftF;
    if (supF) p.manager_id = supF;
    if (cellF) p.cell = cellF;
    if (fCat) p.category = fCat;
    return p;
  }, [dateFrom, dateTo, today, factory, shiftF, supF, cellF, fCat]);

  // The search reaches «Tahlil» too, a beat after the last keystroke.
  const [qStats, setQStats] = useState(() => q.trim());
  useEffect(() => {
    const id = setTimeout(() => setQStats(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);

  const listKey = ["cell-concerns", "list", params];
  const { data: list } = useQuery({
    queryKey: listKey,
    queryFn: () => api.get("/api/cell-concerns", { params }).then((r) => r.data),
    enabled: ready,
    // A filter changes the key: the rows on screen stay until the new answer
    // lands. A skeleton in their place unmounted the card holding the
    // FilterPanel, and the phone's filter sheet closed under the finger on
    // every pick (audit F7). The skeleton is the FIRST load's alone.
    placeholderData: keepPreviousData,
  });
  const { data: stats } = useQuery({
    queryKey: ["cell-concerns", "stats", params, qStats],
    queryFn: () => api.get("/api/cell-concerns/stats", {
      params: qStats ? { ...params, q: qStats } : params,
    }).then((r) => r.data),
    enabled: ready && tab === "analysis",
    placeholderData: keepPreviousData,
  });

  // Search first, then the status view — counted in between, so each pill
  // says how many rows it would show. An unknown status reads as open (todo).
  const found = useMemo(() => {
    const all = list?.rows || [];
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((r) =>
      `${r.seq} ${r.worker_name || ""} ${r.cell_code || ""} ${r.concern_text || ""}`
        .toLowerCase().includes(needle)
    );
  }, [list, q]);
  const nOpen = useMemo(() => found.filter((r) => r.status !== "done").length, [found]);
  const rows = useMemo(() => (view === "all" ? found
    : found.filter((r) => (r.status === "done") === (view === "done"))), [found, view]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["cell-concerns"] });

  const [detail, setDetail] = useState(null);
  const [comments, setComments] = useState(null);

  // A phone draws the three tabs as the page's own navigation: 44px segments
  // across the width, words only («Yozish» — the bar already names the page),
  // so the three fit a 320px screen without scrolling.
  const tabs = phone ? [
    { value: "write",    label: P.tabWrite },
    { value: "register", label: t("cellConcerns.tab.register") },
    { value: "analysis", label: t("cellConcerns.tab.analysis") },
  ] : [
    { value: "write",    label: <span className="inline-flex items-center gap-1.5"><MessageSquarePlus size={15} />{t("cellConcerns.tab.write")}</span> },
    { value: "register", label: <span className="inline-flex items-center gap-1.5"><ListChecks size={15} />{t("cellConcerns.tab.register")}</span> },
    { value: "analysis", label: <span className="inline-flex items-center gap-1.5"><ChartNoAxesColumn size={15} />{t("cellConcerns.tab.analysis")}</span> },
  ];

  // Scope controls live INSIDE the FilterPanel, never as loose selects above
  // the table. The period control stays inline beside it. Each narrowed level
  // names the NEAREST level above that narrowed it, so a short list never
  // reads as missing data.
  const shiftLabel = shiftF ? `S${shiftF}` : null;
  const plantLabel = chain && factory != null ? factorySection?.display : null;
  const supLabel = supOpts.find((o) => o.value === supF)?.label;
  const narrowed = (x, n) => (x ? tp(t, "concerns.narrowedBy", { x, n }) : null);
  const sections = [
    factorySection,
    chain && {
      key: "shift", icon: Layers, label: t("filter.shift"),
      active: shiftF != null, display: shiftLabel || "", onClear: () => setFShift(null),
      render: () => (
        <SegmentedToggle fill value={shiftF} onChange={setFShift}
          options={[[null, t("filter.all")], [1, "S1"], [2, "S2"]]} />
      ),
    },
    chain && {
      key: "sup", icon: UserRound, label: t("tasks.colSupervisor"),
      active: !!supF, display: supLabel || "", onClear: () => setFSup(""),
      render: ({ close }) => (
        <PickFilter
          value={supF} close={close} onChange={setFSup}
          searchable={supOpts.length > MANY_CELLS}
          note={narrowed(shiftLabel || plantLabel, supOpts.length)}
          opts={[{ value: "", label: t("cellConcerns.all") }, ...supOpts]}
        />
      ),
    },
    canCell && {
      key: "cell", icon: LayoutGrid, label: t("cellConcerns.f.cell"), active: !!cellF,
      display: cellF, onClear: () => setFCell(""),
      render: ({ close }) => (
        <PickFilter
          value={cellF} close={close} onChange={setFCell}
          searchable={cellOpts.length > MANY_CELLS}
          note={narrowed(supLabel || shiftLabel || plantLabel, cellOpts.length)}
          opts={[{ value: "", label: t("cellConcerns.all") }, ...cellOpts]}
        />
      ),
    },
    {
      key: "cat", icon: Tag, label: t("cellConcerns.f.category"), active: !!fCat,
      display: fCat ? t(`concerns.category.${fCat}`) : "", onClear: () => setFCat(""),
      render: ({ close }) => (
        <PickFilter
          value={fCat} close={close} onChange={setFCat} searchable
          opts={[{ value: "", label: t("cellConcerns.all") },
                 ...CATEGORIES.map((k) => ({ value: k, label: t(`concerns.category.${k}`) }))]}
        />
      ),
    },
  ].filter(Boolean);

  const count = (label, n) => (
    <span className="inline-flex items-center gap-1.5">
      {label}
      {list && <span className="tabular-nums" style={{ opacity: 0.75 }}>{n}</span>}
    </span>
  );
  const viewOpts = [
    ["open", count(t("cellConcerns.view.open"), nOpen)],
    ["done", count(t("cellConcerns.st.done"), found.length - nOpen)],
    ["all", count(t("cellConcerns.all"), found.length)],
  ];

  // The status view is the register's own; «Tahlil» gets the rest.
  const toolbar = (register) => (
    <>
      <DateRangePicker
        dateFrom={dateFrom} dateTo={dateTo}
        setDateFrom={(v) => setRange({ from: v })} setDateTo={(v) => setRange({ to: v })}
        compactLabel triggerClassName="px-3 py-2 text-sm"
      />
      <FilterPanel sections={sections} />
      {/* A phone lists the open concerns first and folds the resolved ones
          under them (RegisterTab), so it needs no open / resolved switch —
          three counted pills never fitted a 320px row. */}
      {register && !phone && (
        <SegmentedToggle value={view} onChange={setView} options={viewOpts}
          ariaLabel={t("cellConcerns.f.status")} />
      )}
      <div className="flex-1 min-w-0 max-md:hidden" />
      <SearchInput value={q} onChange={setQ} placeholder={t("cellConcerns.searchPh")}
        className={phone ? "w-full" : undefined} />
    </>
  );
  const anyFilter = !!(shiftF || supF || cellF || fCat || q.trim());

  // On a phone the bar carries the title (Layout names the page as the menu
  // does — «Havotirlar» for a leader) and the heading with its sentence about
  // who writes here goes: the page explains nothing (the operator, 2026-11-20).
  return (
    <Layout>
      <div className="space-y-4">
        <div className="max-md:hidden">
          <h1 className="text-xl font-semibold" style={{ color: "var(--text-1)" }}>
            {t("cellConcerns.title")}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-3)" }}>
            {t("cellConcerns.subtitle")}
          </p>
        </div>

        <SegmentedToggle
          value={tab} onChange={setTab} options={tabs} asTabs
          size={phone ? "lg" : "md"} fill={phone}
          ariaLabel={t("cellConcerns.title")}
        />

        {tab === "write" && (
          <WriteTab
            cells={cells} t={t}
            loading={metaLoading} failed={metaError && !meta}
            retrying={metaFetching} onRetry={() => refetchMeta()}
            onFiled={(row) => { refresh(); show(tp(t, "cellConcerns.filed", { no: row.seq }), "success"); }}
            onError={(msg) => show(msg, "error")}
          />
        )}

        {tab === "register" && (
          <RegisterTab
            t={t} rows={rows} pageKey={[view, fShift, fSup, fCell, fCat, q].join("|")} loading={!list} toolbar={toolbar(true)}
            lang={lang} P={P} phone={phone} found={found}
            onOpen={setDetail} onComments={setComments}
            anyFilter={anyFilter}
            noneOpen={view === "open" && !rows.length && found.length > 0}
            onClearFilters={() => {
              setFShift(null); setFSup(""); setFCell(""); setFCat(""); setQ("");
            }}
          />
        )}

        {tab === "analysis" && (
          <AnalysisTab t={t} stats={stats} toolbar={toolbar(false)} phone={phone} lang={lang} />
        )}
      </div>

      {detail && (
        <DetailModal
          t={t} row={detail} onClose={() => setDetail(null)}
          phone={phone} lang={lang} P={P}
          // A leader deletes no concern (the operator, 2026-11-20; the server
          // refuses it too — concerns.may_delete). Everybody else keeps it.
          canDelete={!!meta && meta.role !== "leader"}
          onComments={() => setComments(detail)}
          onDone={(msg, tone = "success") => { refresh(); setDetail(null); show(msg, tone); }}
          onError={(msg) => show(msg, "error")}
        />
      )}

      {comments && (
        <CommentsModal
          endpoint={`/api/concerns/${comments.id}/comments`}
          queryKey={["concern-comments", comments.id]}
          refreshKeys={[["cell-concerns"]]}
          title={tp(t, "cellConcerns.commentsTitle", { no: comments.seq })}
          subtitle={comments.cell_code}
          onClose={() => setComments(null)}
          zIndex={detail ? 60 : 50}
        />
      )}

      {toastNode}
    </Layout>
  );
}

/* ── Tab 1 · the worker's form ─────────────────────────────────────────── */

function WriteTab({ cells, t, loading, failed, retrying, onRetry, onFiled, onError }) {
  const only = cells.length === 1 ? cells[0].code : "";
  const { tl } = useTranslit();
  const [cell, setCell] = useState(only);
  const [pick, setPick] = useState(null);       // the person picked off the cell's list
  const [query, setQuery] = useState("");
  const [dq, setDq] = useState("");             // the query, once typing pauses
  const [cat, setCat] = useState("");
  const [text, setText] = useState("");
  const [errs, setErrs] = useState({});
  const [done, setDone] = useState(null);
  const [left, setLeft] = useState(0);

  useEffect(() => { if (cells.length === 1) setCell(cells[0].code); }, [cells]);
  const worker = pick?.cell === cell ? pick : null;   // a pick belongs to its cell
  useEffect(() => {
    const iv = setTimeout(() => setDq(query.trim()), 250);
    return () => clearTimeout(iv);
  }, [query]);

  // The cell's people from Verifix; 2+ letters reach the rest of the plant.
  const people = useQuery({
    queryKey: ["cell-concern-workers", cell, dq],
    queryFn: () => api.get("/api/cell-concerns/workers", { params: { cell, q: dq } }).then((r) => r.data),
    enabled: !!cell,
    placeholderData: keepPreviousData,
  });
  const rows = useMemo(() => people.data?.rows || [], [people.data]);
  const workerOptions = useMemo(() => {
    const list = worker && !rows.some((w) => w.employee_id === worker.employee_id) ? [worker, ...rows] : rows;
    return list.map((w) => ({
      value: w.employee_id,
      short: tl(w.name),
      title: [tl(w.name), w.job].filter(Boolean).join(" · "),
      label: (
        <>
          <span className="block truncate">{tl(w.name)}</span>
          {(w.job || w.code) && (
            <span className="block truncate text-[11px] max-md:text-xs" style={{ color: "var(--text-3)" }}>
              {[w.code !== cell && w.code, w.job].filter(Boolean).join(" · ")}
            </span>
          )}
        </>
      ),
    }));
  }, [rows, worker, cell, tl]);
  const workerEmpty = people.isFetching || dq !== query.trim() ? t("cellConcerns.nameSearching")
    : query.trim().length < 2 ? t("cellConcerns.nameTypeMore")
    : t("cellConcerns.nameNone");

  const reset = () => {
    setCell(cells.length === 1 ? cells[0].code : "");
    setPick(null); setQuery(""); setCat(""); setText(""); setErrs({}); setDone(null);
  };

  // The form clears itself so the NEXT worker never finds the last one's
  // answers, and the countdown says so rather than wiping under their hands.
  useEffect(() => {
    if (!done) return;
    setLeft(RESET_AFTER_MS / 1000);
    const iv = setInterval(() => setLeft((s) => (s <= 1 ? (reset(), 0) : s - 1)), 1000);
    return () => clearInterval(iv);
  }, [done]);

  const file = useMutation({
    mutationFn: (body) => api.post("/api/cell-concerns", body).then((r) => r.data),
    onSuccess: (row) => { setDone(row); onFiled(row); },
    onError: (e) => onError(e?.response?.data?.detail || t("cellConcerns.saveFailed")),
  });

  const submit = (e) => {
    e.preventDefault();
    const next = {
      cell: !cell, name: !worker, cat: !cat, text: !text.trim(),
    };
    setErrs(next);
    if (Object.values(next).some(Boolean)) {
      onError(t("cellConcerns.fillRequired"));
      return;
    }
    file.mutate({
      cell_code: cell, worker_id: worker.employee_id, worker_name: worker.name, category: cat,
      concern_text: text.trim(),
    });
  };

  if (done) {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl px-6 py-12 text-center"
           style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <div className="w-16 h-16 mx-auto mb-4 rounded-full grid place-items-center"
             style={{ background: rgba("#22c55e", 0.13), border: `1px solid ${rgba("#22c55e", 0.3)}`, color: "#22c55e" }}>
          <Check size={30} />
        </div>
        <h2 className="text-xl font-semibold mb-2" style={{ color: "var(--text-1)" }}>
          {t("cellConcerns.done.title")}
        </h2>
        <p className="text-sm mx-auto mb-5" style={{ color: "var(--text-2)", maxWidth: "46ch" }}>
          {t("cellConcerns.done.body")}
        </p>
        <div className="inline-flex items-center gap-5 px-5 py-3 rounded-xl mb-6"
             style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)" }}>
          <Receipt k={t("cellConcerns.done.no")} v={`№${done.seq}`} />
          <div className="w-px self-stretch" style={{ background: "var(--border-md)" }} />
          <Receipt k={t("cellConcerns.f.cell")} v={done.cell_code} />
        </div>
        <div>
          <Button size="lg" onClick={reset}>{t("cellConcerns.done.again")}</Button>
        </div>
        <div className="text-[11px] max-md:text-xs mt-4" style={{ color: "var(--text-4)" }}>
          {tp(t, "cellConcerns.done.countdown", { n: left })}
        </div>
      </div>
    );
  }

  // «No cell assigned» is a statement about the registry, so it is printed only
  // for an ANSWER with no cells — never while the answer is on its way, and
  // never for a request that failed. Both used to print it, which sends the
  // reader to an admin to assign a cell that is already assigned.
  if (loading) return <SkeletonBlock className="max-w-2xl mx-auto h-80" />;

  if (failed) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title={t("common.loadFailed")}
        message={t("cellConcerns.metaFailed")}
        showUploadLink={false}
        action={
          <Button variant="secondary" onClick={onRetry} loading={retrying}>
            {t("common.retry")}
          </Button>
        }
      />
    );
  }

  if (!cells.length) {
    return (
      <EmptyState
        icon={Inbox}
        title={t("cellConcerns.noCells.title")}
        message={t("cellConcerns.noCells.body")}
        showUploadLink={false}
      />
    );
  }

  return (
    <form className="max-w-2xl mx-auto space-y-4" onSubmit={submit} noValidate>
      {cells.length > 1 && (
        <Card>
          <Step n={1} label={t("cellConcerns.step.cell")} required />
          {cells.length > MANY_CELLS ? (
            // Searchable dropdown — StyledSelect is THE dropdown template, so
            // this is the same control the rest of the platform uses rather
            // than a scrollable tile grid nobody can find their code in. The
            // option carries the cell's LEADER beside the code (cellLabel), the
            // one extra fact a cell is allowed to be named by, because at this
            // size the reader is an admin choosing among other people's cells.
            <StyledSelect
              value={cell}
              onChange={(v) => { setCell(v); setErrs((e) => ({ ...e, cell: false })); }}
              options={cells.map((c) => ({
                value: c.code, label: cellLabel(c.code, c.leader_name), title: c.code,
              }))}
              placeholder={t("cellConcerns.cellPick")}
              searchable
              searchPlaceholder={t("cellConcerns.cellSearchPh")}
              // Height goes in triggerClassName, NOT the `style` prop:
              // StyledSelect documents `style` as "extra inline styles on the
              // trigger button" but never spreads it, so anything passed there
              // is silently dropped. 52px matches the name/text inputs above.
              triggerClassName="px-3.5 text-base h-[52px]"
            />
          ) : (
            <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(112px,1fr))" }}>
              {cells.map((c) => (
                <button
                  key={c.code} type="button" aria-pressed={cell === c.code}
                  onClick={() => { setCell(c.code); setErrs((e) => ({ ...e, cell: false })); }}
                  className="h-20 rounded-xl flex flex-col items-center justify-center transition-colors"
                  style={{
                    background: cell === c.code ? "var(--brand-bg)" : "var(--bg-inner)",
                    border: `1px solid ${cell === c.code ? "var(--brand)" : "var(--border-md)"}`,
                    color: cell === c.code ? "var(--brand-text)" : "var(--text-1)",
                  }}
                >
                  <span className="text-2xl font-bold tabular-nums">{c.code}</span>
                  <span className="text-[11px] max-md:text-xs" style={{ color: "var(--text-4)" }}>
                    {t("cellConcerns.cellWord")}
                  </span>
                </button>
              ))}
            </div>
          )}
          {errs.cell && <Err text={t("cellConcerns.err.cell")} />}
        </Card>
      )}

      <Card>
        <Step n={cells.length > 1 ? 2 : 1} label={t("cellConcerns.step.name")} required />
        <StyledSelect
          value={worker?.employee_id ?? null}
          ariaLabel={t("cellConcerns.step.name")}
          onChange={(v) => {
            const w = rows.find((r) => r.employee_id === v);
            if (w) { setPick({ ...w, cell }); setErrs((x) => ({ ...x, name: false })); }
          }}
          options={workerOptions}
          placeholder={t("cellConcerns.namePh")}
          disabled={!cell}
          searchable onQuery={setQuery}
          searchPlaceholder={t("cellConcerns.nameSearchPh")}
          searchEmpty={workerEmpty}
          triggerClassName="px-3.5 text-base h-[52px]"
        />
        {errs.name && <Err text={t("cellConcerns.err.name")} />}
      </Card>

      <Card>
        <Step n={cells.length > 1 ? 3 : 2} label={t("cellConcerns.step.category")} required />
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(132px,1fr))" }}>
          {CATEGORIES.map((k) => {
            const Icon = CATEGORY_ICON[k];
            const col = CATEGORY_COLOR[k];
            const on = cat === k;
            return (
              <button
                key={k} type="button" aria-pressed={on}
                onClick={() => { setCat(k); setErrs((e) => ({ ...e, cat: false })); }}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-[13px] transition-colors"
                style={{
                  minHeight: 52,
                  background: on ? rgba(col, 0.12) : "var(--bg-inner)",
                  border: `1px solid ${on ? rgba(col, 0.45) : "var(--border)"}`,
                  color: on ? "var(--text-1)" : "var(--text-2)",
                }}
              >
                <span className="w-7 h-7 rounded-lg grid place-items-center shrink-0"
                      style={{ background: rgba(col, 0.13), color: col }}>
                  <Icon size={16} />
                </span>
                <span className="md:truncate max-md:leading-tight max-md:break-words min-w-0">{t(`concerns.category.${k}`)}</span>
              </button>
            );
          })}
        </div>
        {errs.cat && <Err text={t("cellConcerns.err.category")} />}
      </Card>

      <Card>
        <Step n={cells.length > 1 ? 4 : 3} label={t("cellConcerns.step.text")} required />
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setErrs((x) => ({ ...x, text: false })); }}
          placeholder={t("cellConcerns.textPh")} rows={5} aria-invalid={!!errs.text}
          className="w-full px-3.5 py-3.5 rounded-xl text-base outline-none resize-y"
          style={{
            minHeight: 132, background: "var(--bg-inner)", color: "var(--text-1)",
            border: `1px solid ${errs.text ? "#ef4444" : "var(--border-md)"}`,
          }}
        />
        <div className="text-[11px] mt-1.5 max-md:hidden" style={{ color: "var(--text-3)" }}>
          {t("cellConcerns.textHint")}
        </div>
        {errs.text && <Err text={t("cellConcerns.err.text")} />}
      </Card>

      <div className="flex items-center gap-4 flex-wrap pt-1">
        <Button type="submit" size="lg" loading={file.isPending} icon={Check}
                className="!h-14 !px-7 !text-base">
          {t("cellConcerns.submit")}
        </Button>
      </div>
    </form>
  );
}

const Card = ({ children }) => (
  <div className="rounded-2xl p-5"
       style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
    {children}
  </div>
);

const Step = ({ n, label, required }) => (
  <div className="flex items-center gap-2 mb-3 text-[11px] max-md:text-xs font-bold uppercase tracking-[0.07em]"
       style={{ color: "var(--text-3)" }}>
    <span className="w-5 h-5 rounded-full grid place-items-center text-[11px] max-md:text-xs tracking-normal"
          style={{ background: "var(--brand-bg)", color: "var(--brand-text)" }}>{n}</span>
    {label}
    {required && <span style={{ color: "#ef4444" }}>*</span>}
  </div>
);

const Err = ({ text }) => (
  <div className="flex items-center gap-1.5 text-xs mt-2" style={{ color: "#ef4444" }}>
    <AlertTriangle size={14} /> {text}
  </div>
);

const Receipt = ({ k, v }) => (
  <div>
    <div className="text-[10.5px] max-md:text-xs font-bold uppercase tracking-[0.07em]" style={{ color: "var(--text-4)" }}>{k}</div>
    <div className="text-lg font-bold tabular-nums" style={{ color: "var(--text-1)" }}>{v}</div>
  </div>
);

/* ── Tab 2 · the register ──────────────────────────────────────────────── */

function StatusChip({ row, t }) {
  const over = isOverdue(row);
  const col = over ? "#ef4444" : ST[row.status]?.color || "#94a3b8";
  const Icon = over ? AlertTriangle : ST[row.status]?.icon || CircleDot;
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] max-md:text-xs font-medium whitespace-nowrap"
          style={{ background: rgba(col, 0.13), color: col, border: `1px solid ${rgba(col, 0.28)}` }}>
      <Icon size={12} />
      {over ? t("cellConcerns.st.overdue") : t(`cellConcerns.st.${row.status}`)}
    </span>
  );
}

function CatChip({ k, t }) {
  const col = CATEGORY_COLOR[k] || "#94a3b8";
  const Icon = CATEGORY_ICON[k];
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] whitespace-nowrap"
          style={{ background: rgba(col, 0.12), color: col, border: `1px solid ${rgba(col, 0.25)}` }}>
      {Icon && <Icon size={12} />} {t(`concerns.category.${k}`)}
    </span>
  );
}

// One concern on a phone (2026-11-20, audit K2): what the worker wrote comes
// first — it is what the leader acts on — then who wrote it and where, the
// status, and the day it was filed and the day it is due. The whole card opens
// the dialog; the thread's count rides along as a fact (the dialog's
// «Izohlar» button opens it — a button inside this one would be nested).
function ConcernCard({ r, t, lang, P, onOpen }) {
  const { tl } = useTranslit();
  const Icon = CATEGORY_ICON[r.category];
  const col = CATEGORY_COLOR[r.category] || "#94a3b8";
  const due = r.status !== "done" && r.due_date;
  return (
    <button
      type="button" onClick={() => onOpen(r)}
      className="w-full text-left px-4 py-3.5 flex flex-col gap-2 transition-colors hover:bg-[var(--bg-inner)] border-t border-[var(--border)]"
    >
      <span className="text-[15px] leading-snug line-clamp-3 break-words" style={{ color: "var(--text-1)" }}>
        {r.concern_text}
      </span>
      <span className="flex items-center gap-2 min-w-0 text-[13px]" style={{ color: "var(--text-2)" }}>
        <span className="truncate min-w-0">{r.worker_name ? tl(r.worker_name) : "—"}</span>
        <span className="ml-auto shrink-0"><StatusChip row={r} t={t} /></span>
      </span>
      <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs" style={{ color: "var(--text-3)" }}>
        <span className="tabular-nums font-semibold text-[13px]" style={{ color: "var(--text-1)" }}>{r.cell_code}</span>
        <span className="inline-flex items-center gap-1.5 min-w-0" style={{ color: col }}>
          {Icon && <Icon size={13} className="shrink-0" />}
          <span className="truncate">{t(`concerns.category.${r.category}`)}</span>
        </span>
        <span className="tabular-nums">{phoneDay(r.entry_date, lang)}</span>
        {due && <span className="tabular-nums">{P.due}: {phoneDay(r.due_date, lang)}</span>}
        {r.comment_count > 0 && (
          <span className="inline-flex items-center gap-1 ml-auto tabular-nums" aria-label={`${P.comments}: ${r.comment_count}`}>
            <MessageSquare size={13} /> {r.comment_count}
          </span>
        )}
      </span>
    </button>
  );
}

// The register on a phone (2026-11-20): the open concerns, then the resolved
// ones folded under a 44px row that names their count — no open / resolved
// switch to work first, and opening the fold moves nothing above it.
function PhoneList({ t, lang, P, found, empty, doneOpen, setDoneOpen, onOpen }) {
  if (!found.length) return <div className="py-8">{empty}</div>;
  const open = found.filter((r) => r.status !== "done");
  const done = found.filter((r) => r.status === "done");
  return (
    <div className="[&>*:first-child]:border-t-0">
      {open.length ? open.map((r) => <ConcernCard key={r.id} r={r} t={t} lang={lang} P={P} onOpen={onOpen} />) : (
        <div className="flex items-center justify-center gap-2 px-4 py-6 text-sm" style={{ color: "var(--text-3)" }}>
          <CheckCheck size={16} style={{ color: ST.done.color }} />
          {t("cellConcerns.empty.noneOpen")}
        </div>
      )}
      {done.length > 0 && (
        <>
          <button
            type="button" aria-expanded={doneOpen} onClick={() => setDoneOpen((v) => !v)}
            className="w-full min-h-[48px] px-4 flex items-center gap-2 text-sm font-medium transition-colors hover:bg-[var(--bg-inner)]"
            style={{ borderTop: "1px solid var(--border)", color: "var(--text-2)" }}
          >
            <CheckCheck size={16} style={{ color: ST.done.color }} />
            {t("cellConcerns.st.done")}
            <span className="tabular-nums" style={{ color: "var(--text-3)" }}>{done.length}</span>
            <ChevronDown size={16} className="ml-auto transition-transform" style={{ transform: doneOpen ? "rotate(180deg)" : "none" }} />
          </button>
          {doneOpen && done.map((r) => <ConcernCard key={r.id} r={r} t={t} lang={lang} P={P} onOpen={onOpen} />)}
        </>
      )}
    </div>
  );
}

function RegisterTab({ t, lang, P, phone, found, rows, pageKey, loading, toolbar, onOpen, onComments, anyFilter, noneOpen, onClearFilters }) {
  const { tl } = useTranslit();
  // The phone's resolved concerns stay folded until asked for: the leader
  // opens this list for what still waits on them.
  const [doneOpen, setDoneOpen] = useState(false);
  const { shown, pager } = usePaged(rows, pageKey);
  if (loading) return <SkeletonBlock className="h-80" />;

  const empty = (
    <EmptyState
      icon={Inbox}
      title={t(noneOpen ? "cellConcerns.empty.noneOpen"
        : anyFilter ? "cellConcerns.empty.filtered" : "cellConcerns.empty.title")}
      message={t(noneOpen ? "cellConcerns.empty.noneOpenBody"
        : anyFilter ? "cellConcerns.empty.filteredBody" : "cellConcerns.empty.body")}
      showUploadLink={false}
      action={anyFilter ? (
        <Button variant="secondary" onClick={onClearFilters}>
          {t("cellConcerns.clearFilters")}
        </Button>
      ) : null}
    />
  );

  return (
    <>
    <TableCard
      icon={ListChecks}
      // A phone's tab above already says «Reyestr»: the card opens on its
      // controls instead of a heading repeating the tab.
      title={phone ? null : t("cellConcerns.registerTitle")}
      // The count says what the «Ochiq · Hal qilindi» pill beside the rows
      // already says; a phone has no room to say it twice.
      right={<span className="max-md:hidden">{tp(t, "cellConcerns.nRows", { n: rows.length })}</span>}
      toolbar={toolbar}
      wrap
      mobileUntil="md"
      mobileMaxHeight="none"
      mobile={<PhoneList t={t} lang={lang} P={P} found={found} empty={empty}
                         doneOpen={doneOpen} setDoneOpen={setDoneOpen} onOpen={onOpen} />}
    >
      <thead>
        <tr>
          <Th label="№" />
          <Th label={t("cellConcerns.col.date")} />
          <Th label={t("cellConcerns.col.worker")} />
          <Th label={t("cellConcerns.col.cell")} />
          <Th label={t("cellConcerns.col.category")} />
          <Th label={t("cellConcerns.col.text")} />
          <Th label={t("cellConcerns.col.status")} />
          <Th label={t("cellConcerns.col.comments")} align="center" />
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr>
            <td colSpan={8} className="py-10">
              {empty}
            </td>
          </tr>
        )}
        {shown.map((r) => (
          <tr key={r.id} className="cursor-pointer" onClick={() => onOpen(r)}>
            <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-3)" }}>№{r.seq}</td>
            <td className="px-3 py-2 tabular-nums whitespace-nowrap">{r.entry_date}</td>
            <td className="px-3 py-2">
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <span className="w-6 h-6 rounded-full grid place-items-center text-[10px] font-bold shrink-0"
                      style={{ background: "var(--bg-accent)", color: "var(--text-2)" }}>
                  {initials(r.worker_name)}
                </span>
                {tl(r.worker_name || "")}
              </span>
            </td>
            <td className="px-3 py-2">
              <CellLink id={r.cell_id}>{r.cell_code}</CellLink>
            </td>
            <td className="px-3 py-2"><CatChip k={r.category} t={t} /></td>
            <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>
              <span className="block truncate" style={{ maxWidth: 340 }} title={r.concern_text}>
                {r.concern_text}
              </span>
            </td>
            <td className="px-3 py-2"><StatusChip row={r} t={t} /></td>
            <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
              <CommentsButton count={r.comment_count} onClick={() => onComments(r)} />
            </td>
          </tr>
        ))}
      </tbody>
    </TableCard>
    {!phone && <Pagination {...pager} />}
    </>
  );
}

/* ── the detail modal — status, text, uplift, delete ───────────────────── */

function DetailModal({ t, row, onClose, onComments, onDone, onError, phone, lang, P, canDelete }) {
  const { tl } = useTranslit();
  const [status, setStatus] = useState(row.status);
  const [text, setText] = useState(row.concern_text);
  const [solution, setSolution] = useState("");
  // The deadline is the leader's promise (they hold the concern here): asked
  // when they take it into work, movable while it is there. It starts EMPTY on
  // a row not yet in work — a number the worker once typed is not theirs.
  const [days, setDays] = useState(row.status === "doing" && row.deadline_days != null ? String(row.deadline_days) : "");
  const [uplift, setUplift] = useState(false);
  const [reason, setReason] = useState("");
  const [del, setDel] = useState(false);
  const [err, setErr] = useState(null);
  // A phone shows the worker's text ONCE — the quote — and opens the field
  // only when the leader asks to change it (audit K3). md+ shows both.
  const [editing, setEditing] = useState(false);
  const textRef = useRef(null);
  useEffect(() => { if (editing) textRef.current?.focus(); }, [editing]);
  // ISO on the desktop as before; the phone's one date form below md.
  const day = (iso) => (phone ? phoneDay(iso, lang) : iso);

  const closing = status === "done" && row.status !== "done";
  const starting = status === "doing" && row.status !== "doing";
  // Taking it into work — or giving it a first deadline — counts from today;
  // moving one already running keeps its start (the endpoint's own rule), so
  // the preview names the day the server will store.
  const dueFrom = starting || row.deadline_days == null
    ? localISO(new Date()) : (row.deadline_from || row.entry_date);
  const dueHint = days === ""
    ? t("concerns.deadlineAsk")
    : dueFrom === localISO(new Date())
      ? t("concerns.dueFromToday").replace("{date}", day(plusDays(dueFrom, Number(days))))
      : t("concerns.dueFromDay").replace("{from}", day(dueFrom)).replace("{date}", day(plusDays(dueFrom, Number(days))));
  const fail = (e, fallback) => e?.response?.data?.detail || t(fallback);

  const save = useMutation({
    mutationFn: () => api.put(`/api/concerns/${row.id}`, {
      concern_text: text.trim(), status, solution: solution.trim() || undefined,
      cell_code: row.cell_code, category: row.category,
      // In work: the number in the box. Anywhere else the row's own, untouched —
      // the endpoint refuses a deadline change outside work.
      deadline_days: status === "doing" ? (days === "" ? null : Number(days)) : row.deadline_days,
      entry_date: row.entry_date,
    }),
    onSuccess: () => onDone(tp(t, "cellConcerns.saved", { no: row.seq })),
    onError: (e) => onError(fail(e, "cellConcerns.saveFailed")),
  });

  const doUplift = useMutation({
    mutationFn: () => api.post(`/api/concerns/${row.id}/escalate`, {
      direction: "up", reason: reason.trim(),
    }),
    onSuccess: () => onDone(tp(t, "cellConcerns.uplifted", { no: row.seq }), "info"),
    onError: (e) => setErr(fail(e, "cellConcerns.saveFailed")),
  });

  const doDelete = useMutation({
    mutationFn: () => api.delete(`/api/concerns/${row.id}`),
    onSuccess: () => onDone(tp(t, "cellConcerns.deleted", { no: row.seq })),
    onError: (e) => setErr(fail(e, "cellConcerns.saveFailed")),
  });

  const submit = () => {
    if (closing && !solution.trim()) {
      onError(t("cellConcerns.err.solution"));
      return;
    }
    if (status === "doing" && days === "" && (starting || row.deadline_days != null)) {
      onError(t("concerns.deadlineRequired"));
      return;
    }
    save.mutate();
  };

  return (
    <>
      <Modal
        onClose={onClose}
        title={tp(t, "cellConcerns.detailTitle", { no: row.seq })}
        subtitle={`${row.cell_code} · ${day(row.entry_date)}`}
        maxWidth="max-w-2xl"
        // A phone's footer keeps the three answers (cancel · raise · save),
        // stacked; the rare destructive one sits behind the header's ⋮.
        phoneMenu={canDelete ? [
          { key: "delete", label: t("common.delete"), icon: Trash2, tone: "danger", onSelect: () => setDel(true) },
        ] : null}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} className="max-md:min-h-[44px]">{t("common.cancel")}</Button>
            {canDelete && (
              <Button variant="danger" tint icon={Trash2} onClick={() => setDel(true)} className="max-md:hidden">
                {t("common.delete")}
              </Button>
            )}
            <div className="flex-1 max-md:hidden" />
            <Button variant="secondary" tint icon={ArrowUp} onClick={() => setUplift(true)} className="max-md:min-h-[44px]">
              {t("cellConcerns.uplift")}
            </Button>
            <Button onClick={submit} loading={save.isPending} className="max-md:min-h-[44px]">{t("common.save")}</Button>
          </>
        }
      >
        <div className={`relative rounded-r-xl px-4 py-3.5 text-[14.5px] leading-relaxed max-md:pr-12 ${editing ? "max-md:hidden" : ""}`}
             style={{ background: "var(--bg-inner)", borderLeft: "3px solid var(--brand)", color: "var(--text-1)" }}>
          {row.concern_text}
          <div className="mt-3 text-xs flex items-center gap-2" style={{ color: "var(--text-3)" }}>
            <UserRound size={13} /> {tp(t, "cellConcerns.filedBy", { name: row.worker_name ? tl(row.worker_name) : "—" })}
          </div>
          {phone && (
            <button
              type="button" onClick={() => setEditing(true)}
              aria-label={P.editText} title={P.editText}
              className="absolute top-1 right-1 w-11 h-11 rounded-xl grid place-items-center transition-colors hover:bg-[var(--bg-card)]"
              style={{ color: "var(--text-3)" }}
            >
              <Pencil size={16} />
            </button>
          )}
        </div>

        <Field label={t("cellConcerns.col.status")}>
          <SegmentedToggle
            value={status} onChange={setStatus} fill
            options={STATUSES.map((s) => ({ value: s, label: t(`cellConcerns.st.${s}`) }))}
            ariaLabel={t("cellConcerns.col.status")}
          />
        </Field>

        {status === "doing" && (
          // A phone drops the «how many days?» prompt (the label asks it)
          // and keeps the line that names the due day once one is typed.
          <Field label={t("concerns.fieldDeadline")} required={starting}
                 hint={phone && days === "" ? undefined : dueHint}>
            <input
              type="number" inputMode="numeric" min={0} max={MAX_DEADLINE_DAYS}
              value={days}
              onChange={(e) => {
                const v = e.target.value.trim();
                if (v === "") { setDays(""); return; }
                const n = Math.floor(Number(v));
                if (Number.isFinite(n)) setDays(String(Math.min(MAX_DEADLINE_DAYS, Math.max(0, n))));
              }}
              className="w-full px-3 py-2 rounded-xl text-sm max-md:text-base max-md:min-h-[44px] outline-none"
              style={{ background: "var(--bg-inner)", color: "var(--text-1)", border: "1px solid var(--border-md)" }}
            />
          </Field>
        )}

        {closing && (
          <Field label={t("cellConcerns.solution")} required
                 hint={phone ? undefined : t("cellConcerns.solutionHint")}>
            <textarea
              value={solution} onChange={(e) => setSolution(e.target.value)}
              rows={3} placeholder={t("cellConcerns.solutionPh")}
              className="w-full px-3 py-2 rounded-xl text-sm max-md:text-base outline-none resize-y"
              style={{ background: "var(--bg-inner)", color: "var(--text-1)", border: "1px solid var(--border-md)" }}
            />
          </Field>
        )}

        {(!phone || editing) && (
          <Field label={t("cellConcerns.col.text")} hint={phone ? undefined : t("cellConcerns.editHint")}>
            <textarea
              ref={textRef}
              value={text} onChange={(e) => setText(e.target.value)} rows={phone ? 5 : 3}
              className="w-full px-3 py-2 rounded-xl text-sm max-md:text-base outline-none resize-y"
              style={{ background: "var(--bg-inner)", color: "var(--text-1)", border: "1px solid var(--border-md)" }}
            />
          </Field>
        )}

        <div className="flex flex-wrap gap-6 pt-1">
          {/* The deadline once: while it is being set the field above says it,
              and a phone prints no «—» for one never set. */}
          {(!phone || (row.due_date && status !== "doing")) && (
            <Meta k={t("cellConcerns.deadlineWord")}
                  v={row.due_date
                    ? `${tp(t, "cellConcerns.days", { n: row.deadline_days })} · ${day(row.due_date)}`
                    : "—"} />
          )}
          <Meta k={t("cellConcerns.brigadir")} v={row.brigadir_name || "—"} />
          {!phone && (
            <Meta k={t("cellConcerns.col.comments")}
                  v={<Button size="sm" variant="ghost" onClick={onComments}>
                       {tp(t, "cellConcerns.openThread", { n: row.comment_count || 0 })}
                     </Button>} />
          )}
        </div>
        {/* The thread as a real button on a phone, its count on it. */}
        {phone && (
          <Button variant="secondary" size="lg" className="w-full min-h-[44px]" icon={MessageSquare} onClick={onComments}>
            {P.comments}
            <span className="tabular-nums" style={{ color: "var(--text-3)" }}>{row.comment_count || 0}</span>
          </Button>
        )}
      </Modal>

      {uplift && (
        <Modal
          onClose={() => { setUplift(false); setErr(null); }}
          title={t("cellConcerns.uplift")}
          subtitle={tp(t, "cellConcerns.upliftTo", { name: row.brigadir_name || "" })}
          maxWidth="max-w-md" zIndex={60}
          footer={
            <>
              <Button variant="secondary" onClick={() => { setUplift(false); setErr(null); }}>
                {t("common.cancel")}
              </Button>
              <div className="flex-1" />
              <Button
                icon={ArrowUp} loading={doUplift.isPending}
                onClick={() => {
                  if (!reason.trim()) { setErr(t("cellConcerns.err.reason")); return; }
                  doUplift.mutate();
                }}
              >
                {t("cellConcerns.upliftDo")}
              </Button>
            </>
          }
        >
          <div className="flex gap-2.5 px-3.5 py-3 rounded-xl text-[13px] leading-relaxed max-md:hidden"
               style={{ background: rgba("#3b82f6", 0.09), border: `1px solid ${rgba("#3b82f6", 0.25)}`, color: "var(--text-2)" }}>
            <Info size={16} style={{ color: "#3b82f6", flex: "none", marginTop: 2 }} />
            <span>{t("cellConcerns.upliftWarn")}</span>
          </div>
          <Field label={t("cellConcerns.reason")} required hint={phone ? undefined : t("cellConcerns.reasonHint")}
                 error={err}>
            <textarea
              value={reason} onChange={(e) => { setReason(e.target.value); setErr(null); }}
              rows={4} placeholder={t("cellConcerns.reasonPh")}
              className="w-full px-3 py-2 rounded-xl text-sm max-md:text-base outline-none resize-y"
              style={{ background: "var(--bg-inner)", color: "var(--text-1)", border: "1px solid var(--border-md)" }}
            />
          </Field>
        </Modal>
      )}

      {del && (
        <ConfirmDialog
          tone="danger"
          title={t("cellConcerns.deleteTitle")}
          message={tp(t, "cellConcerns.deleteBody", { name: row.worker_name ? tl(row.worker_name) : "—" })}
          confirmLabel={t("common.delete")}
          loading={doDelete.isPending}
          error={err}
          onCancel={() => { setDel(false); setErr(null); }}
          onConfirm={() => doDelete.mutate()}
        />
      )}
    </>
  );
}

const Meta = ({ k, v }) => (
  <div className="flex flex-col gap-1">
    <span className="text-[10.5px] max-md:text-xs font-bold uppercase tracking-[0.07em]" style={{ color: "var(--text-4)" }}>{k}</span>
    <span className="text-[13.5px]" style={{ color: "var(--text-1)" }}>{v}</span>
  </div>
);

/* ── Tab 3 · analysis ──────────────────────────────────────────────────── */

function AnalysisTab({ t, stats, toolbar, phone, lang }) {
  const { tl } = useTranslit();
  if (!stats) return <SkeletonBlock className="h-80" />;
  const s = stats;
  const maxCat = Math.max(1, ...s.by_category.map((c) => c.n));
  const maxWorker = Math.max(1, ...s.by_worker.map((w) => w.n));
  const maxTrend = Math.max(1, ...s.trend.map((d) => Math.max(d.filed, d.done)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">{toolbar}</div>

      {/* Two figures a row on a phone — six one per row took a screen and a
          half (audit K7). */}
      <div className="grid gap-3" style={{ gridTemplateColumns: phone ? "repeat(2,minmax(0,1fr))" : "repeat(auto-fit,minmax(168px,1fr))" }}>
        <Kpi label={t("cellConcerns.kpi.total")} value={s.total} rail="var(--brand)"
             sub={tp(t, "cellConcerns.kpi.workers", { n: s.workers })} />
        <Kpi label={t("cellConcerns.st.todo")} value={s.by_status.todo} rail={ST.todo.color} color={ST.todo.color} />
        <Kpi label={t("cellConcerns.st.doing")} value={s.by_status.doing} rail={ST.doing.color} color={ST.doing.color} />
        <Kpi label={t("cellConcerns.st.done")} value={s.by_status.done} rail={ST.done.color} color={ST.done.color}
             sub={tp(t, "cellConcerns.kpi.pct", { n: s.resolved_pct })} />
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: phone ? "repeat(2,minmax(0,1fr))" : "repeat(auto-fit,minmax(180px,1fr))" }}>
        <Kpi small label={t("cellConcerns.kpi.avgDays")}
             value={s.avg_days == null ? "—" : s.avg_days} sub={t("cellConcerns.kpi.days")} />
        <Kpi small label={t("cellConcerns.kpi.overdue")} value={s.overdue}
             color={s.overdue ? "#ef4444" : undefined} sub={t("cellConcerns.kpi.overdueSub")} />
      </div>

      {/* One card a row: three of these grow with their data, and two growing
          cards never share a row (the operator, 2026-09-30) — a long list
          splits into two columns INSIDE its card on a wide screen instead. */}
      <div className="grid gap-4">
        <Panel icon={LayoutGrid} title={t("cellConcerns.chart.byCategory")}>
          {s.by_category.length === 0 ? <NoData t={t} /> : <Cols n={s.by_category.length}>{s.by_category.map((c) => (
            <Bar key={c.key} label={t(`concerns.category.${c.key}`)} n={c.n}
                 pct={(c.n / maxCat) * 100} color={CATEGORY_COLOR[c.key] || "#94a3b8"} />
          ))}</Cols>}
        </Panel>

        <Panel icon={TrendingUp} title={t("cellConcerns.chart.trend")}>
          <Trend data={s.trend} max={maxTrend} compact={phone}
                 fmt={phone ? (d) => phoneDay(d, lang) : undefined} />
          <Legend items={[
            [t("cellConcerns.legend.filed"), "#3b82f6"],
            [t("cellConcerns.legend.done"), ST.done.color],
          ]} />
        </Panel>

        <Panel icon={ListChecks} title={t("cellConcerns.chart.byCell")}>
          {s.by_cell.length === 0 ? <NoData t={t} /> : <Cols n={s.by_cell.length}>{s.by_cell.map((c) => (
            <div key={c.code} className="grid items-center gap-3 mb-3 break-inside-avoid"
                 style={{ gridTemplateColumns: "72px 1fr 44px" }}>
              <span className="text-[13px] font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{c.code}</span>
              <span className="h-[22px] flex rounded-md overflow-hidden" style={{ background: "var(--bg-inner)" }}>
                {STATUSES.map((st) => c[st] > 0 && (
                  <span key={st} title={`${t(`cellConcerns.st.${st}`)}: ${c[st]}`}
                        style={{ background: ST[st].color, width: `${(c[st] / c.n) * 100}%` }} />
                ))}
              </span>
              <span className="text-right text-[13px] font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{c.n}</span>
            </div>
          ))}</Cols>}
          <Legend items={STATUSES.map((st) => [t(`cellConcerns.st.${st}`), ST[st].color])} />
        </Panel>

        <Panel icon={Users} title={t("cellConcerns.chart.byWorker")}>
          {s.by_worker.length === 0 ? <NoData t={t} /> : <Cols n={s.by_worker.length}>{s.by_worker.map((w) => (
            <Bar key={w.employee_id || w.name} label={tl(w.name)} n={w.n} pct={(w.n / maxWorker) * 100}
                 color="var(--brand)" />
          ))}</Cols>}
        </Panel>
      </div>
    </div>
  );
}

const Kpi = ({ label, value, sub, rail, color, small }) => (
  <div className="relative rounded-2xl px-5 py-4 max-md:px-4 max-md:py-3 overflow-hidden"
       style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
    {rail && <span className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: rail }} />}
    <div className="text-[10.5px] max-md:text-xs font-bold uppercase tracking-[0.07em] max-md:tracking-[0.03em] max-md:break-words" style={{ color: "var(--text-3)" }}>{label}</div>
    <div className={small ? "text-lg font-semibold tabular-nums" : "text-3xl max-md:text-2xl font-semibold tabular-nums"}
         style={{ color: color || "var(--text-1)", lineHeight: 1.15 }}>{value}</div>
    {sub && <div className="text-xs mt-0.5" style={{ color: "var(--text-3)" }}>{sub}</div>}
  </div>
);

const Panel = ({ icon, title, children }) => (
  <div className="rounded-2xl overflow-hidden"
       style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
    <SectionHead icon={icon} title={title} />
    <div className="p-5">{children}</div>
  </div>
);

// A ranking longer than six rows reads in two columns on a wide screen, top to
// bottom then across; a phone and a laptop keep one.
const Cols = ({ n, children }) => (
  <div className={n > 6 ? "xl:columns-2 xl:gap-x-12" : undefined}>{children}</div>
);

const Bar = ({ label, n, pct, color }) => (
  <div className="grid items-center gap-3 mb-3 break-inside-avoid" style={{ gridTemplateColumns: "116px 1fr 40px" }}>
    <span className="text-xs truncate" style={{ color: "var(--text-2)" }} title={label}>{label}</span>
    <span className="h-[22px] rounded-md overflow-hidden" style={{ background: "var(--bg-inner)" }}>
      <span className="block h-full rounded-md" style={{ background: color, width: `${pct}%` }} />
    </span>
    <span className="text-right text-[13px] font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{n}</span>
  </div>
);

const Legend = ({ items }) => (
  <div className="flex flex-wrap gap-4 mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
    {items.map(([label, color]) => (
      <span key={label} className="inline-flex items-center gap-2 text-xs" style={{ color: "var(--text-3)" }}>
        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} /> {label}
      </span>
    ))}
  </div>
);

const NoData = ({ t }) => (
  <div className="py-8 text-center text-xs" style={{ color: "var(--text-4)" }}>
    {t("cellConcerns.noData")}
  </div>
);

// Small inline trend — two lines on one scale, every gridline naming a value
// the chart actually reaches. Deliberately not ApexCharts: two 14-point series
// need no chart engine, and no engine means no tooltip wrapper to strip.
// `compact` (a phone): a narrower drawing, so its numbers render at a readable
// size once the 480-wide one is scaled down to a 300px card.
// Wider than a phone it is drawn at its own measured width, so a full-row card
// keeps 10px labels and a 160px height instead of scaling the drawing up.
function Trend({ data, max, compact = false, fmt = (d) => d.slice(5) }) {
  const [boxRef, boxW] = useElementWidth();
  const W = compact ? 320 : boxW ? Math.max(boxW, 320) : 480, H = compact ? 150 : 160, L = compact ? 30 : 26, R = 8, T = 10, B = compact ? 24 : 22;
  const fs = compact ? 12 : 10;
  const iw = W - L - R, ih = H - T - B, n = data.length;
  const x = (i) => L + (n <= 1 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v) => T + ih - (v / max) * ih;
  const path = (key) => data.map((d, i) => `${i ? "L" : "M"}${x(i)} ${y(d[key])}`).join(" ");
  const ticks = [0, Math.round(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <svg ref={boxRef} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }} role="img" aria-hidden="true">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} y1={y(v)} x2={W - R} y2={y(v)} stroke="var(--border)" strokeWidth="1" />
          <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize={fs} fill="var(--text-4)">{v}</text>
        </g>
      ))}
      <path d={path("filed")} fill="none" stroke="#3b82f6" strokeWidth="2.2" strokeLinejoin="round" />
      <path d={path("done")} fill="none" stroke="#22c55e" strokeWidth="2.2" strokeLinejoin="round" />
      {data.length > 0 && (
        <>
          <text x={L} y={H - 6} fontSize={fs} fill="var(--text-4)">{fmt(data[0].d)}</text>
          <text x={W - R} y={H - 6} textAnchor="end" fontSize={fs} fill="var(--text-4)">
            {fmt(data[data.length - 1].d)}
          </text>
        </>
      )}
    </svg>
  );
}
