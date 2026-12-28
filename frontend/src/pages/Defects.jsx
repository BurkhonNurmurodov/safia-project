/**
 * «Nuqsonlar» (/defects, 2026-11-30) — the floor's paper «Контрольный лист»,
 * alive: a leader picks ONE cell and ONE SKU, and the week opens as the sheet
 * — defects down the side, the days across, brak · produced · brak % under
 * them. Concept: the sheet is the page; TODAY is the lit lane the leader types
 * into, every defect wears one hue in its row and in its Pareto bar, and the
 * month reads as a pulse of brak % against its own month line.
 *
 * Rules and reach: backend `services/defects.py` + `routers/defects.py`,
 * docs/defects.md. The server ships every answer (which day is editable, which
 * defect stood when, the figures), so this page derives nothing from the
 * viewer's role or the browser's clock.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import { ArrowRight, ArrowUpDown, BarChart3, CalendarDays, Check, CircleDashed, ClipboardList, Layers, LayoutGrid, Package, PartyPopper, TriangleAlert, UserCog } from "lucide-react";
import Layout from "../components/layout/Layout";
import TableCard, { EmptyRow, SectionHead } from "../components/ui/DataTable";
import ActionMenu from "../components/ui/ActionMenu";
import Button from "../components/ui/Button";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DayStepper from "../components/ui/DayStepper";
import DateRangePicker, { localISO } from "../components/ui/DateRangePicker";
import EmptyState from "../components/ui/EmptyState";
import FormField from "../components/ui/FormField";
import Modal from "../components/ui/Modal";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import SortableList from "../components/ui/SortableList";
import StyledSelect from "../components/ui/StyledSelect";
import { QtyCell, QtyField } from "../components/ui/QtyCell";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useToast } from "../components/ui/Toast";
import { factoryName, useFactory, useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useChartTheme } from "../hooks/useChartTheme";
import useElementWidth from "../hooks/useElementWidth";
import useIsMobile from "../hooks/useIsMobile";
import { usePersistentState } from "../hooks/usePersistentState";
import { ticksForWidth } from "../utils/chartRange";
import { useTranslit } from "../utils/transliterate";
import { cellLabel } from "../utils/cellName";
import api from "../utils/api";
import DefectsRegister from "../components/defects/DefectsRegister";
import DefectsAnalysis from "../components/defects/DefectsAnalysis";
import { DefectCode, RATE_HUE, hueOf } from "../components/defects/defectsUtil";
import { TXT, fill } from "./defectsText";

const NO_PARAMS = {};
const TABS = ["input", "register", "analytics"];
const NO_FILTERS = { shift: null, unit: [], cell: [], defect: [] };
const TODAY_BG = "rgba(200,151,63,0.10)";   // the lit lane: today, in the action gold
const TODAY_HEAD = `linear-gradient(rgba(200,151,63,0.16), rgba(200,151,63,0.16)), var(--bg-inner)`;
const TODAY_CELL = "bg-[rgba(200,151,63,0.10)]";
const OFF_BG = "repeating-linear-gradient(135deg, transparent 0 6px, var(--border) 6px 7px)";
const STICKY = { position: "sticky", left: 0, zIndex: 5, background: "var(--bg-card)" };
const STICKY_LEAD = { ...STICKY, boxShadow: "6px 0 6px -6px rgba(0,0,0,0.22)" };
const STICKY_END = { position: "sticky", right: 0, zIndex: 5, background: "var(--bg-card)", boxShadow: "-1px 0 0 var(--border)" };

// ── dates, as plain ISO strings (never through UTC) ─────────────────────────
const parse = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
const mondayOf = (s) => { const dt = parse(s); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); return iso(dt); };
const firstOf = (s) => `${s.slice(0, 8)}01`;
const ddmm = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
const addDays = (s, n) => { const dt = parse(s); dt.setDate(dt.getDate() + n); return iso(dt); };
// A name under an upright bar, in lines of ~14 characters.
const lines = (text) => String(text).split(" ").reduce((out, w) => {
  const last = out[out.length - 1];
  if (last && (last + " " + w).length <= 14) out[out.length - 1] = `${last} ${w}`;
  else out.push(w);
  return out;
}, []);

// A round ceiling a little above the tallest bar, in at most five steps of
// 1 · 2 · 2.5 · 5 × 10ⁿ (whole steps for whole numbers): 34 → 40 by 10s, 3 → 4.
const niceRoof = (top, whole) => {
  const raw = Math.max(top * 1.15, whole ? 1 : 0.1);
  const p = 10 ** Math.floor(Math.log10(raw / 5));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p)
    .filter((st) => !whole || Number.isInteger(st)).find((st) => raw / st <= 5) || 10 * p;
  const ticks = Math.ceil(raw / step - 1e-9);
  return { roof: Math.round(ticks * step * 1000) / 1000, ticks };
};

// Is this SKU — or this whole cell — answered for today? A typed number (0
// too) is the answer, an empty line is not; blank where nothing is owed.
// Always the same width, so a name never shifts when its mark appears.
function Filled({ T, ok }) {
  const Icon = ok ? Check : CircleDashed;
  return (
    <span className="inline-flex w-4 shrink-0 justify-center" title={ok == null ? undefined : ok ? T.filled : T.notFilled}>
      {ok != null && <Icon size={14} strokeWidth={2.5} style={{ color: ok ? "var(--status-ok)" : "var(--status-warn)" }}
        aria-label={ok ? T.filled : T.notFilled} />}
    </span>
  );
}

const errText = (T, e) => {
  const raw = e?.response?.data?.detail_raw;
  const code = raw?.code;
  if (code === "bad_value" && raw?.decimals === 1) return T.err.bad_value1;
  if (code && T.err[code]) return fill(T.err[code], { name: raw.name ?? "", code: raw.defect_code ?? "" });
  return fill(T.fail, { e: e?.response?.data?.detail || e?.message || "" });
};

export default function Defects() {
  const { t, lang } = useLang();
  const T = TXT[lang] || TXT.uz;
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  const loc = lang === "en" ? "en-US" : "ru-RU";
  const num = (v, d = 1) => (v == null ? "—" : Number(v).toLocaleString(loc, { maximumFractionDigits: d }));
  const pct = (v) => (v == null ? "—" : `${Number(v).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

  // ── the cell and the SKU ──────────────────────────────────────────────────
  const factorySection = useFactorySection();
  const cellsParams = useFactoryParams(NO_PARAMS);
  const cellsQ = useQuery({
    queryKey: ["defects-cells", cellsParams],
    queryFn: () => api.get("/api/defects/cells", { params: cellsParams }).then((r) => r.data),
  });
  const cells = useMemo(() => cellsQ.data?.cells || [], [cellsQ.data]);
  const [cellPick, setCellPick] = usePersistentState("defects.cell", null);
  const cellId = cells.some((c) => c.id === cellPick) ? cellPick : cells.length === 1 ? cells[0].id : null;
  const cell = cells.find((c) => c.id === cellId) || null;

  const [week, setWeek] = useState(null);          // the shown week's Monday; null = the current one
  const skusQ = useQuery({
    queryKey: ["defects-skus", cellId, week],
    enabled: cellId != null,
    placeholderData: (prev, prevQ) => (prevQ?.queryKey?.[1] === cellId ? prev : undefined),
    queryFn: () => api.get("/api/defects/skus", { params: { cell: cellId, date: week || undefined } }).then((r) => r.data),
  });
  const today = skusQ.data?.today || null;
  const skus = useMemo(() => skusQ.data?.skus || [], [skusQ.data]);
  const [skuPick, setSkuPick] = usePersistentState("defects.sku", null);
  const skuId = skus.some((s) => s.id === skuPick) ? skuPick : skus.length === 1 ? skus[0].id : null;
  const skuOf = (s) => (s ? `${tx(s.name)}${s.op ? ` · ${tx(s.op)}` : ""}` : "");

  const weekKey = ["defects-week", cellId, skuId, week];
  const weekQ = useQuery({
    queryKey: weekKey,
    enabled: !!(cellId && skuId),
    placeholderData: (prev, prevQ) => (prevQ?.queryKey?.[1] === cellId && prevQ?.queryKey?.[2] === skuId ? prev : undefined),
    queryFn: () => api.get("/api/defects/week", { params: { cell: cellId, sku: skuId, date: week || undefined } }).then((r) => r.data),
  });
  const [month, setMonth] = useState(null);        // the shown month's first day; null = the current one
  const monthQ = useQuery({
    queryKey: ["defects-month", cellId, skuId, month],
    enabled: !!(cellId && skuId),
    placeholderData: (prev, prevQ) => (prevQ?.queryKey?.[1] === cellId && prevQ?.queryKey?.[2] === skuId ? prev : undefined),
    queryFn: () => api.get("/api/defects/month", { params: { cell: cellId, sku: skuId, month: month || undefined } }).then((r) => r.data),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["defects-week", cellId, skuId] });
    qc.invalidateQueries({ queryKey: ["defects-month", cellId, skuId] });
    qc.invalidateQueries({ queryKey: ["defects-overview"] });
    qc.invalidateQueries({ queryKey: ["defects-skus", cellId] });
    qc.invalidateQueries({ queryKey: ["defects-cells"] });
  };

  // ── what today still has no number for (2026-12-22): every SKU that works
  // today wants one on at least one of its defects — what the leaders' «№14»
  // task is checked on at the shift's end (`defects.progress`, server-side).
  const owed = skus.filter((s) => s.filled != null);
  const nDone = owed.filter((s) => s.filled).length;
  const at = owed.findIndex((s) => s.id === skuId);
  const nextSku = [...owed.slice(at + 1), ...owed.slice(0, at + 1)].find((s) => !s.filled && s.id !== skuId) || null;
  const nextCell = cells.find((c) => c.id !== cellId && c.left > 0) || null;
  const [jump, setJump] = useState(null);          // the cell opened by «next»: its first empty SKU follows
  useEffect(() => {
    if (jump == null || jump !== cellId || !skusQ.data || skusQ.isPlaceholderData) return;
    setJump(null);
    const first = skusQ.data.skus.find((s) => s.filled === false);
    if (first) setSkuPick(first.id);
  }, [jump, cellId, skusQ.data, skusQ.isPlaceholderData]); // eslint-disable-line react-hooks/exhaustive-deps
  const goNext = () => {
    if (nextSku) setSkuPick(nextSku.id);
    else if (nextCell) { setCellPick(nextCell.id); setSkuPick(null); setJump(nextCell.id); }
  };

  // ── three tabs (2026-12-02): «Kiritish» is the sheet, exactly as it was;
  // «Ro'yxat» and «Tahlil» read every cell the viewer may see at once, over a
  // period, through ONE answer (`/api/defects/overview`). The tab is in the
  // URL, and the last one a viewer used is where the page opens next time.
  const [params, setParams] = useSearchParams();
  const [lastTab, setLastTab] = usePersistentState("defects.tab", "input");
  const tabParam = params.get("tab");
  const tab = TABS.includes(tabParam) ? tabParam : TABS.includes(lastTab) ? lastTab : "input";
  const setTab = (v) => {
    setLastTab(v);
    setParams((p) => { const n = new URLSearchParams(p); n.set("tab", v); return n; }, { replace: true });
  };
  const todayIso = localISO(new Date());
  // A link may name the period and the scope (`defectsLink` — «Hisobotlar»'
  // Brak %, 2026-12-03): `from` / `to`, `shift` and `brig` (unit ids), read
  // once and then dropped from the address bar, the tab staying.
  const [linked] = useState(() => {
    const day = (k) => (/^\d{4}-\d{2}-\d{2}$/.test(params.get(k) || "") ? params.get(k) : null);
    const from = day("from"), to = day("to");
    if (!from || !to || from > to) return null;
    const sh = Number(params.get("shift"));
    const units = params.getAll("brig").flatMap((v) => v.split(",")).map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    return { from, to: to > todayIso ? todayIso : to, shift: sh === 1 || sh === 2 ? sh : null, units };
  });
  useEffect(() => {
    if (!linked) return;
    setParams((p) => {
      const n = new URLSearchParams(p);
      ["from", "to", "shift", "brig"].forEach((k) => n.delete(k));
      return n;
    }, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The last 30 days, the picker's own «Oxirgi 30 kun»: a month-to-date
  // default would open on a day or two of data at every month's start.
  const [dateFrom, setDateFrom] = useState(() => linked?.from || addDays(todayIso, -29));
  const [dateTo, setDateTo] = useState(() => linked?.to || todayIso);
  const [f, setF] = useState(() => (linked ? { ...NO_FILTERS, shift: linked.shift, unit: linked.units } : NO_FILTERS));
  const ovBase = useMemo(() => ({ date_from: dateFrom, date_to: dateTo }), [dateFrom, dateTo]);
  const ovScope = useFactoryParams(ovBase);
  const ovParams = { ...ovScope, shift: f.shift ?? undefined, unit: f.unit, cell: f.cell, defect: f.defect };
  const ovQ = useQuery({
    queryKey: ["defects-overview", ovParams],
    enabled: tab !== "input",
    placeholderData: (prev) => prev,
    queryFn: () => api.get("/api/defects/overview", { params: ovParams }).then((r) => r.data),
  });
  const filtered = f.shift != null || f.unit.length > 0 || f.cell.length > 0 || f.defect.length > 0;
  const clearAll = () => setF(NO_FILTERS);
  // A bar or a row opens what it stands for: a cell or a defect narrows
  // «Ro'yxat» to it (on top of what is already picked), an SKU opens its
  // control sheet on the week — and the month — of the day it names.
  const openRegister = (patch) => { setF((s) => ({ ...s, ...patch })); setTab("register"); };
  const openSheet = (id, sku, day) => {
    setCellPick(id);
    setSkuPick(sku);
    setWeek(mondayOf(day) >= mondayOf(todayIso) ? null : mondayOf(day));
    setMonth(firstOf(day) >= firstOf(todayIso) ? null : firstOf(day));
    setTab("input");
  };

  // ── the filter bar ────────────────────────────────────────────────────────
  // On a phone (below md) the cell and the SKU are two labelled pickers under
  // the week — what is switched most, in sight and one tap away (the
  // operator, 2026-11-30: the folded filter button and its chips are «really
  // uncomfortable … as a mobile user»). md and up: the FilterPanel, pinned.
  const phone = useIsMobile(768);
  const fac = useFactory();
  const sections = [];
  if (cellsQ.data?.scope?.kind === "all" && factorySection) sections.push(factorySection);
  const cellName = (c) => `${c.code}${c.leader ? ` · ${tl(c.leader)}` : ""}`;
  sections.push({
    key: "cell", icon: LayoutGrid, label: T.fCell, pinned: true,
    static: cells.length === 1,
    active: cell != null, display: cell ? cellName(cell) : "",
    onClear: cells.length > 1 ? () => setCellPick(null) : undefined,
    render: ({ close } = {}) => (
      <PickFilter
        searchable close={close} value={cellId}
        opts={cells.map((c) => ({ value: c.id, title: cellName(c), label: (
          <span className="inline-flex items-center gap-2 min-w-0">
            {c.left != null && <Filled T={T} ok={c.left === 0} />}
            <span className="font-mono font-semibold">{c.code}</span>
            {c.leader && <span className="truncate" style={{ color: "var(--text-3)" }}>{tl(c.leader)}</span>}
          </span>
        ) }))}
        onChange={(v) => { setCellPick(v); setSkuPick(null); }}
      />
    ),
  });
  if (cell) {
    sections.push({
      key: "sku", icon: Package, label: T.fSku, pinned: true,
      static: skus.length === 1,
      active: skuId != null, display: skuOf(skus.find((s) => s.id === skuId)),
      onClear: skus.length > 1 ? () => setSkuPick(null) : undefined,
      render: ({ close } = {}) => (
        <PickFilter
          searchable close={close} value={skuId}
          opts={skus.map((s) => ({ value: s.id, title: `${skuOf(s)} ${s.sap_code || ""}`, label: (
            <span className="inline-flex items-center gap-2 min-w-0">
              {owed.length > 0 && <Filled T={T} ok={s.filled} />}
              <span className="truncate">{skuOf(s)}</span>
              {s.sap_code && <span className="font-mono text-[11px] shrink-0" style={{ color: "var(--text-3)" }}>{s.sap_code}</span>}
            </span>
          ) }))}
          onChange={setSkuPick}
        />
      ),
    });
  }

  // «Ro'yxat» / «Tahlil»: plant → shift → brigadir → cell, then the defect.
  // The lists are what the period holds in reach (`facets`, before these
  // picks); each level narrows the one below it, and a pick the narrowed list
  // no longer offers is dropped.
  const facets = ovQ.data?.facets || { units: [], cells: [], defects: [] };
  const inShift = (x, st) => st.shift == null || x.shift === st.shift;
  const narrow = (st) => {
    const unit = st.unit.filter((id) => facets.units.some((u) => u.id === id && inShift(u, st)));
    const ok = (c) => inShift(c, st) && (!unit.length || unit.includes(c.unit_id));
    return { ...st, unit, cell: st.cell.filter((id) => facets.cells.some((c) => c.id === id && ok(c))) };
  };
  const shifts = [...new Set(facets.units.map((u) => u.shift).filter((n) => n === 1 || n === 2))].sort();
  const unitOpts = facets.units.filter((u) => inShift(u, f));
  const cellOpts = facets.cells.filter((c) => inShift(c, f) && (!f.unit.length || f.unit.includes(c.unit_id)));
  const unitName = (id) => tl(facets.units.find((u) => u.id === id)?.name || `#${id}`);
  const ovCellName = (id) => {
    const c = facets.cells.find((x) => x.id === id);
    return c ? cellLabel(c.code, c.leader ? tl(c.leader) : "") : `#${id}`;
  };
  const defectOf = (id) => facets.defects.find((x) => x.id === id);
  const defName = (id) => { const d = defectOf(id); return d ? `${d.code} ${tx(d.name)}` : `#${id}`; };
  const shiftNote = f.shift != null ? fill(T.shiftN, { n: f.shift }) : null;
  const cellNote = [shiftNote, f.unit.length === 1 ? unitName(f.unit[0]) : f.unit.length ? `${T.fUnit}: ${f.unit.length}` : null]
    .filter(Boolean).join(" · ");
  const ovSections = [
    cellsQ.data?.scope?.kind === "all" && factorySection ? { ...factorySection, group: T.grpWhere } : null,
    (shifts.length > 1 || f.shift != null) && {
      key: "shift", icon: Layers, label: T.fShift, group: T.grpWhere, active: f.shift != null,
      display: shiftNote || "", onClear: () => setF((st) => narrow({ ...st, shift: null })),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={f.shift ?? "__all__"}
          opts={[{ value: "__all__", label: T.all }, ...shifts.map((n) => ({ value: n, label: fill(T.shiftN, { n }) }))]}
          onChange={(v) => setF((st) => narrow({ ...st, shift: v === "__all__" ? null : Number(v) }))} />
      ),
    },
    (facets.units.length > 1 || f.unit.length > 0) && {
      key: "unit", icon: UserCog, label: T.fUnit, group: T.grpWhere, active: f.unit.length > 0,
      display: f.unit.map(unitName).join(", "), onClear: () => setF((st) => narrow({ ...st, unit: [] })),
      render: () => (
        <OptsFilter searchable opts={unitOpts.map((u) => u.id)} sel={f.unit} labelOf={unitName}
          onChange={(v) => setF((st) => narrow({ ...st, unit: v }))}
          note={shiftNote ? `${shiftNote} · ${unitOpts.length}` : null} />
      ),
    },
    (facets.cells.length > 1 || f.cell.length > 0) && {
      key: "cell", icon: LayoutGrid, label: T.fCell, group: T.grpWhere, active: f.cell.length > 0,
      display: f.cell.map(ovCellName).join(", "), onClear: () => setF((st) => ({ ...st, cell: [] })),
      render: () => (
        <OptsFilter searchable opts={cellOpts.map((c) => c.id)} sel={f.cell} labelOf={ovCellName}
          onChange={(v) => setF((st) => ({ ...st, cell: v }))}
          note={cellNote ? `${cellNote} · ${cellOpts.length}` : null} />
      ),
    },
    (facets.defects.length > 1 || f.defect.length > 0) && {
      key: "defect", icon: TriangleAlert, label: T.fDefect, group: T.grpWhat, active: f.defect.length > 0,
      display: f.defect.map(defName).join(", "), onClear: () => setF((st) => ({ ...st, defect: [] })),
      render: () => (
        <OptsFilter searchable opts={facets.defects.map((d) => d.id)} sel={f.defect} labelOf={defName}
          render={(id) => {
            const d = defectOf(id);
            return d ? <span className="inline-flex items-center gap-2 min-w-0"><DefectCode code={d.code} /><span className="truncate">{tx(d.name)}</span></span> : `#${id}`;
          }}
          onChange={(v) => setF((st) => ({ ...st, defect: v }))} />
      ),
    },
  ].filter(Boolean);

  const thisMonday = today ? mondayOf(today) : null;
  const shownMonday = week || thisMonday;
  const pickWeek = (s) => { const m = mondayOf(s); setWeek(thisMonday && m >= thisMonday ? null : m); };
  // A jump from «Ro'yxat» / «Tahlil» names a week by the browser's clock; the
  // cell's own today (a night unit's runs a day behind after midnight) decides
  // whether it is the current week — the one rows are added in.
  useEffect(() => {
    if (week && thisMonday && week >= thisMonday) setWeek(null);
    if (month && today && month >= firstOf(today)) setMonth(null);
  }, [week, thisMonday, month, today]);

  // ── the body ──────────────────────────────────────────────────────────────
  let body;
  if (cellsQ.isLoading) {
    body = <SkeletonBlock className="h-72 rounded-2xl" />;
  } else if (cellsQ.isError) {
    body = <Failed T={T} onRetry={() => cellsQ.refetch()} />;
  } else if (!cells.length) {
    body = <Card><EmptyState icon={LayoutGrid} title={T.noCells} message={T.noCellsMsg} showUploadLink={false} height="h-56" /></Card>;
  } else if (!cell) {
    body = (
      <Card>
        <EmptyState icon={ClipboardList} title={T.pickTitle} message={T.pickMsg} showUploadLink={false} height="h-64"
          action={phone ? null : <StyledSelect value={null} placeholder={T.fCell} searchable className="w-72 max-w-full" ariaLabel={T.fCell}
            options={cells.map((c) => ({ value: c.id, label: cellName(c) }))}
            onChange={(v) => { setCellPick(v); setSkuPick(null); }} />} />
      </Card>
    );
  } else if (skusQ.isLoading) {
    body = <SkeletonBlock className="h-72 rounded-2xl" />;
  } else if (!skus.length) {
    body = (
      <Card>
        <EmptyState icon={Package} title={T.noSkus} showUploadLink={false} height="h-56"
          message={fill(T.noSkusMsg, { cell: cell.code, week: shownMonday ? `${ddmm(shownMonday)} – ${ddmm(addDays(shownMonday, 6))}` : "" })} />
      </Card>
    );
  } else if (!skuId) {
    body = (
      <Card>
        <EmptyState icon={Package} title={T.pickTitle} message={T.pickMsg} showUploadLink={false} height="h-64"
          action={phone ? null : <StyledSelect value={null} placeholder={T.fSku} searchable className="w-80 max-w-full" ariaLabel={T.fSku}
            options={skus.map((s) => ({ value: s.id, label: skuOf(s) }))} onChange={setSkuPick} />} />
      </Card>
    );
  } else {
    body = (
      <div className="space-y-4">
        <WeekSheet T={T} t={t} tx={tx} num={num} pct={pct} q={weekQ} qKey={weekKey}
          shown={{ sku: phone && skus.length > 1, cell: phone && cells.length > 1 }}
          cellId={cellId} skuId={skuId} isThisWeek={!week} refresh={refresh} toast={toast} qc={qc} />
        <Pareto T={T} tx={tx} num={num} q={weekQ} />
        <MonthCard T={T} num={num} pct={pct} q={monthQ} today={today}
          value={month || (today ? firstOf(today) : null)}
          onChange={(s) => setMonth(today && firstOf(s) >= firstOf(today) ? null : firstOf(s))} />
      </div>
    );
  }

  const input = tab === "input";
  return (
    <Layout title={T.title}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle asTabs value={tab} onChange={setTab} ariaLabel={T.title} fill={phone}
            className={phone ? "w-full" : ""}
            options={[["input", T.tabInput], ["register", T.tabRegister], ["analytics", T.tabAnalytics]]} />
          {input ? (
            <>
              {cell && today && (
                <DayStepper week value={shownMonday} onChange={pickWeek} max={today} compactUntil="md" fillPhone />
              )}
              {!phone && <FilterPanel sections={sections} />}
            </>
          ) : (
            <>
              <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} setDateFrom={setDateFrom} setDateTo={setDateTo}
                max={todayIso} compactLabel triggerClassName="px-3 py-2 text-sm" />
              <FilterPanel sections={ovSections} />
            </>
          )}
        </div>
        {input && phone && <PhonePickers T={T} t={t} lang={lang} fac={cellsQ.data?.scope?.kind === "all" ? fac : null}
          cells={cells} cellId={cellId} cellName={cellName} skus={cell ? skus : []} skuId={skuId} skuOf={skuOf}
          onCell={(v) => { setCellPick(v); setSkuPick(null); }} onSku={setSkuPick} />}
        {input && cell?.can_edit && !week && owed.length > 0 && (
          <TodayBar T={T} done={nDone} total={owed.length} nextSku={nextSku} nextCell={nextCell} onNext={goNext} />
        )}
        {input ? body : tab === "register" ? (
          <DefectsRegister q={ovQ} T={T} t={t} tl={tl} tx={tx} num={num} pct={pct}
            filtered={filtered} onClearAll={clearAll} onOpen={(r) => openSheet(r.cell_id, r.sku, r.date)} />
        ) : (
          <DefectsAnalysis q={ovQ} T={T} t={t} tl={tl} tx={tx} pct={pct}
            filtered={filtered} onClearAll={clearAll}
            onCell={(id) => openRegister({ cell: [id] })} onDefect={(id) => openRegister({ defect: [id] })}
            onSku={(x) => openSheet(x.cell_id, x.sku, x.last)} />
        )}
      </div>
      {toast.node}
    </Layout>
  );
}

// Today's progress over the cell's SKUs, and the way to the next one with no
// number. Its height never changes: the button only fades out when nothing is
// left, so a typed number does not move the sheet under the hand.
function TodayBar({ T, done, total, nextSku, nextCell, onNext }) {
  const all = done === total;
  const more = nextSku || nextCell;
  return (
    <div className="rounded-2xl px-4 py-3 flex items-center gap-3 max-sm:flex-wrap"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="flex-1 min-w-0 max-sm:basis-full" role="status">
        <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-1)" }}>
          <Filled T={T} ok={all} />
          {fill(T.todayDone, { a: done, b: total })}
        </p>
        <p className="mt-0.5 pl-6 text-xs" style={{ color: "var(--text-3)" }}>{T.zeroHint}</p>
      </div>
      <Button variant="secondary" size="lg" icon={ArrowRight} disabled={!more} onClick={onNext}
        className={`max-sm:w-full max-sm:h-11 ${more ? "" : "invisible"}`}>
        {nextSku || !nextCell ? T.nextSku : fill(T.nextCell, { code: nextCell.code })}
      </Button>
    </div>
  );
}

// The phone's pickers: the plant (an admin's or top manager's, when there is
// a choice), the cell and the SKU — each a labelled, finger-sized select,
// drawn only when it offers more than one answer.
function PhonePickers({ T, t, lang, fac, cells, cellId, cellName, skus, skuId, skuOf, onCell, onSku }) {
  const big = "px-3 py-2.5 text-base";
  const plants = fac && fac.enabled && !fac.locked && fac.factories.length > 1
    ? fac.factories.map((f) => ({ value: f.id, label: factoryName(f, lang) || f.code }))
    : null;
  // Several plants may be picked (every page, 2026-12-09): none = «All».
  const picked = fac?.factory == null ? [] : Array.isArray(fac.factory) ? fac.factory : [fac.factory];
  const showCell = cells.length > 1;
  const showSku = skus.length > 1;
  if (!plants && !showCell && !showSku) return null;
  return (
    <div className="space-y-2">
      {plants && (
        <FormField label={t("factory.label")}>
          <StyledSelect multiple value={picked} options={plants} triggerClassName={big} ariaLabel={t("factory.label")}
            allLabel={t("factory.all")} onChange={(v) => fac.setFactory(v)} />
        </FormField>
      )}
      {(showCell || showSku) && (
        <div className="flex gap-2">
          {showCell && (
            <div className={showSku ? "w-[38%] shrink-0" : "flex-1 min-w-0"}>
              <FormField label={T.fCell}>
                <StyledSelect value={cellId} placeholder={T.fCell} triggerClassName={big} ariaLabel={T.fCell}
                  searchable={cells.length > 8} searchPlaceholder={T.fCell}
                  options={cells.map((c) => ({ value: c.id, title: cellName(c), short: c.code,
                    label: <span className="flex items-center gap-2 min-w-0">{c.left != null && <Filled T={T} ok={c.left === 0} />}<span className="truncate">{cellName(c)}</span></span> }))} onChange={onCell} />
              </FormField>
            </div>
          )}
          {showSku && (
            <div className="flex-1 min-w-0">
              <FormField label={T.fSku}>
                <StyledSelect value={skuId} placeholder={T.fSku} triggerClassName={big} ariaLabel={T.fSku}
                  searchable={skus.length > 8} searchPlaceholder={T.fSku}
                  options={skus.map((s) => ({ value: s.id, title: skuOf(s), short: skuOf(s),
                    label: <span className="flex items-center gap-2 min-w-0">{skus.some((x) => x.filled != null) && <Filled T={T} ok={s.filled} />}<span className="truncate">{skuOf(s)}</span></span> }))} onChange={onSku} />
              </FormField>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Card({ children }) {
  return <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>{children}</div>;
}

function Failed({ T, onRetry }) {
  return (
    <Card>
      <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false} height="h-48"
        action={<Button variant="secondary" size="sm" onClick={onRetry}>{T.retry}</Button>} />
    </Card>
  );
}

// ── the week: the control sheet ──────────────────────────────────────────────
function WeekSheet({ T, t, tx, num, pct, q, qKey, cellId, skuId, isThisWeek, refresh, toast, qc, shown: picked }) {
  const scrollRef = useRef(null);
  const [removing, setRemoving] = useState(null);
  const [removeErr, setRemoveErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [ordering, setOrdering] = useState(false);
  const [pday, setPday] = useState(null);           // the day a phone shows
  const data = q.data;

  const namesQ = useQuery({
    queryKey: ["defects-names"],
    enabled: !!data?.can_edit && isThisWeek,
    queryFn: () => api.get("/api/defects/names").then((r) => r.data),
    staleTime: 60_000,
  });

  // The lit lane in view on a narrow screen: the scroller brings today's
  // column beside the sticky names once the sheet is drawn.
  const todayIso = data?.today;
  useEffect(() => {
    const sc = scrollRef.current;
    const th = sc?.querySelector("[data-today='1']");
    if (!sc || !th || sc.scrollWidth <= sc.clientWidth) return;
    const first = sc.querySelector("th");
    sc.scrollLeft = Math.max(0, th.offsetLeft - (first?.offsetWidth || 0) - 8);
  }, [todayIso, skuId]);

  if (q.isLoading) return <SkeletonBlock className="h-72 rounded-2xl" />;
  if (q.isError || !data) return <Failed T={T} onRetry={() => q.refetch()} />;

  const days = data.days;
  const rows = data.rows;
  const fig = data.figures;
  const dec = data.sku?.decimals ?? 0;
  const canMenu = data.can_edit || data.can_rename;
  const live = (r, d) => r.live.includes(d.date);

  const save = (row, day, value) => {
    const prev = qc.getQueryData(qKey);
    qc.setQueryData(qKey, (old) => old && {
      ...old,
      rows: old.rows.map((r) => (r.defect_id !== row.defect_id ? r : {
        ...r, values: value != null ? { ...r.values, [day]: value } : Object.fromEntries(Object.entries(r.values).filter(([k]) => k !== day)),
      })),
    });
    api.put("/api/defects/count", { cell_id: cellId, sku: skuId, defect_id: row.defect_id, date: day, value })
      .then(refresh)
      .catch((e) => { qc.setQueryData(qKey, prev); toast.show(errText(T, e), "error"); });
  };

  const add = (body) => api.post("/api/defects/rows", { cell_id: cellId, sku: skuId, ...body })
    .then((r) => { refresh(); toast.show(fill(T.added, { name: tx(r.data.defect.name) }), "success"); })
    .catch((e) => toast.show(errText(T, e), "error"));

  const remove = () => {
    setBusy(true);
    api.post("/api/defects/rows/remove", { cell_id: cellId, sku: skuId, defect_id: removing.defect_id })
      .then(() => { toast.show(fill(T.removed, { name: tx(removing.name) }), "success"); setRemoving(null); refresh(); })
      .catch((e) => setRemoveErr(errText(T, e)))
      .finally(() => setBusy(false));
  };

  const standing = new Set(rows.filter((r) => r.standing).map((r) => r.defect_id));
  // A name taken out of the shared list («brak yo'q» is not a defect): its row
  // still shows the days it stood, and the note under the sheet says why.
  const closedRow = rows.find((r) => r.retired && !r.standing);
  const pickable = (namesQ.data || []).filter((n) => !standing.has(n.id))
    .map((n) => ({ value: n.id, label: `${n.code} · ${tx(n.name)}` }));
  const known = new Set((namesQ.data || []).map((n) => tx(n.name).toLowerCase()));

  const dayHead = (d, i) => (
    <th key={d.date} data-today={d.today ? "1" : undefined}
      title={d.closed ? T.closed : undefined}
      className="sticky top-0 z-10 px-2 py-2 text-center font-semibold w-[68px]"
      style={{ background: d.today ? TODAY_HEAD : "var(--bg-inner)", color: d.today ? "var(--brand-text)" : d.worked ? "var(--text-3)" : "var(--text-4)" }}>
      <div className="leading-tight">{T.wd[i]}</div>
      <div className="leading-tight tabular-nums font-medium">{ddmm(d.date)}</div>
    </th>
  );

  const footRow = (label, get, strong) => (
    <tr style={{ borderTop: "1px solid var(--border)" }}>
      <td className="px-3 py-2 font-semibold" style={{ ...STICKY, color: strong ? "var(--text-1)" : "var(--text-2)" }}>{label}</td>
      {days.map((d) => (
        <td key={d.date} className={`px-2 py-2 text-center tabular-nums ${strong ? "font-semibold" : ""}`}
          style={{ background: d.today ? TODAY_BG : undefined, color: "var(--text-1)" }}>
          {d.future ? "" : get(fig.days[d.date] || {})}
        </td>
      ))}
      <td className={`px-2 py-2 text-center tabular-nums ${strong ? "font-bold" : "font-semibold"}`}>{get(fig.total)}</td>
      {canMenu && <td />}
    </tr>
  );

  const uomName = data.sku?.uom ? t(`production.uom.${data.sku.uom}`) : null;
  const orderBtn = data.can_edit && rows.length > 1 ? (
    <Button variant="secondary" size="sm" icon={ArrowUpDown} onClick={() => setOrdering(true)}>{T.order}</Button>
  ) : null;
  // Named once: what a phone's pickers already show above is not repeated here.
  const skuTitle = data.sku && !picked?.sku ? `${tx(data.sku.name)}${data.sku.op ? ` · ${tx(data.sku.op)}` : ""}` : T.sheetTitle;
  const headSub = [skuTitle !== T.sheetTitle && T.sheetTitle, !picked?.cell && data.cell?.code,
    uomName && fill(T.uom, { u: uomName })].filter(Boolean).join(" · ");

  // ── below md: one day at a time, a 44px field per defect ─────────────────
  const shown = days.filter((d) => !d.future);
  const phoneDay = shown.find((d) => d.date === pday) || shown.find((d) => d.today) || shown[shown.length - 1];
  const menuItems = (r) => [
    data.can_rename && { key: "rename", label: T.rename, onSelect: () => setRenaming(r) },
    data.can_edit && r.standing && {
      key: "remove", label: T.remove, tone: "danger",
      disabled: r.has_today, title: r.has_today ? T.removeBlocked : undefined,
      onSelect: () => { setRemoveErr(null); setRemoving(r); },
    },
  ];
  const mobile = phoneDay ? (
    <div className="p-3 space-y-3">
      {shown.length > 1 && (
        <SegmentedToggle size="lg" fill value={phoneDay.date} onChange={setPday} ariaLabel={T.colWeek}
          options={shown.map((d) => ({ value: d.date, label: `${T.wd[days.indexOf(d)]} ${Number(d.date.slice(8))}`,
            title: d.today ? T.today : ddmm(d.date) }))} />
      )}
      {rows.length === 0 ? (
        <div className="py-6 text-center text-sm" style={{ color: "var(--text-3)" }}>{data.can_edit && isThisWeek ? T.noRowsEdit : T.noRows}</div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const hue = hueOf(r.code);
            const on = live(r, phoneDay);
            return (
              <div key={r.defect_id} className="flex items-center gap-2 rounded-xl pl-3 pr-1 py-1.5"
                style={{ background: "var(--bg-inner)" }}>
                <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                  style={{ color: hue, background: `${hue}1f` }}>{r.code}</span>
                <span className="flex-1 min-w-0 truncate text-sm font-medium"
                  style={r.retired ? { color: "var(--text-3)" } : undefined}>{tx(r.name)}</span>
                <div className="w-24 shrink-0">
                  {on ? (
                    <QtyField value={r.values[phoneDay.date] ?? null} decimals={dec} readOnly={!phoneDay.editable}
                      aria={`${r.code} ${tx(r.name)}`} onSave={(n) => save(r, phoneDay.date, n)} />
                  ) : <div className="min-h-[44px] rounded-lg" style={{ background: OFF_BG }} aria-hidden />}
                </div>
                {canMenu && <ActionMenu items={menuItems(r)} label={fill(T.menu, { name: tx(r.name) })} />}
              </div>
            );
          })}
        </div>
      )}
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr style={{ color: "var(--text-3)" }}>
            <th />
            <th className="text-right font-semibold py-1">{phoneDay.today ? T.today : ddmm(phoneDay.date)}</th>
            <th className="text-right font-semibold py-1">{T.colWeek}</th>
          </tr>
        </thead>
        <tbody>
          {[[T.rowBrak, (f) => num(f.brak, dec), true], [T.rowFact, (f) => num(f.fact, dec)], [T.rowPct, (f) => pct(f.pct), true]]
            .map(([label, get, strong]) => (
              <tr key={label} style={{ borderTop: "1px solid var(--border)" }}>
                <td className="py-2 pr-2" style={{ color: strong ? "var(--text-1)" : "var(--text-2)" }}>{label}</td>
                <td className={`py-2 text-right ${strong ? "font-semibold" : ""}`}>{get(fig.days[phoneDay.date] || {})}</td>
                <td className={`py-2 text-right ${strong ? "font-bold" : "font-semibold"}`}>{get(fig.total)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  ) : null;

  return (
    <>
      <TableCard
        head={<SectionHead icon={ClipboardList} color="#14b8a6" size="lg" title={skuTitle}
          subtitle={headSub} right={orderBtn} />}
        fixed minWidth={canMenu ? 760 : 716} maxHeight="none" scrollRef={scrollRef} hover={false}
        mobile={mobile} mobileUntil="md" mobileMaxHeight="none"
        footer={data.can_edit && isThisWeek ? (
          <>
            <StyledSelect
              value={null} placeholder={T.add} options={pickable}
              searchable searchPlaceholder={T.search} creatable
              createLabel={(qq) => (qq && !known.has(qq.toLowerCase()) ? fill(T.addNew, { q: qq }) : null)}
              onCreate={(qq) => qq && add({ name: qq })}
              onChange={(v) => v && add({ defect_id: v })}
              className="w-full sm:w-72" ariaLabel={T.add}
            />
            {/* Under the rows, never above them: why a «brak yo'q» row no longer takes a number. */}
            {closedRow && (
              <p className="flex-1 basis-64 text-xs sm:pl-2" style={{ color: "var(--text-2)" }}>
                {fill(T.retiredNote, { name: tx(closedRow.name) })}
              </p>
            )}
          </>
        ) : null}
      >
        <thead>
          <tr>
            <th className="sticky top-0 z-20 px-3 py-2 text-left font-semibold w-[200px] max-sm:w-[140px]"
              style={{ ...STICKY, zIndex: 20, background: "var(--bg-inner)", color: "var(--text-3)" }}>{T.colDefect}</th>
            {days.map(dayHead)}
            <th className="sticky top-0 z-10 px-2 py-2 text-center font-semibold w-[76px]"
              style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>{T.colWeek}</th>
            {canMenu && <th className="sticky top-0 z-10 w-[44px]" style={{ background: "var(--bg-inner)" }} aria-hidden />}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={days.length + 2 + (canMenu ? 1 : 0)}>
            <span style={{ color: "var(--text-3)" }}>{data.can_edit && isThisWeek ? T.noRowsEdit : T.noRows}</span>
          </EmptyRow>}
          {rows.map((r, ri) => {
            const hue = hueOf(r.code);
            const items = menuItems(r);
            return (
              <tr key={r.defect_id}>
                <td className="px-3 py-2" style={STICKY}
                  title={`${r.code} ${tx(r.name)}${r.retired ? ` · ${T.retiredRow}` : ""}`}>
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                      style={{ color: hue, background: `${hue}1f` }}>{r.code}</span>
                    <span className="truncate font-medium" style={r.retired ? { color: "var(--text-3)" } : undefined}>{tx(r.name)}</span>
                  </span>
                </td>
                {days.map((d) => {
                  const on = live(r, d);
                  const v = r.values[d.date] ?? null;
                  if (!on) return <td key={d.date} style={{ background: OFF_BG }} aria-hidden />;
                  if (d.future) return <td key={d.date} />;
                  return (
                    <QtyCell key={d.date} col={d.date} row={ri} value={v} decimals={dec}
                      readOnly={!d.editable} title={d.closed ? T.closed : undefined}
                      className={d.today ? `font-semibold ${TODAY_CELL}` : ""}
                      onSave={(n) => save(r, d.date, n)}
                    />
                  );
                })}
                <td className="px-2 py-2 text-center tabular-nums font-semibold">{Object.keys(r.values).length ? num(r.total, dec) : "—"}</td>
                {canMenu && (
                  <td className="px-1 text-center">
                    <ActionMenu items={items} label={fill(T.menu, { name: tx(r.name) })} />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot style={{ borderTop: "2px solid var(--border-md)" }}>
          {footRow(T.rowBrak, (f) => num(f.brak, dec), true)}
          {footRow(T.rowFact, (f) => num(f.fact, dec))}
          {footRow(T.rowPct, (f) => pct(f.pct), true)}
        </tfoot>
      </TableCard>

      <ConfirmDialog
        open={!!removing} tone="danger" title={T.removeTitle} loading={busy} error={removeErr}
        message={removing ? fill(T.removeMsg, { name: tx(removing.name) }) : ""}
        confirmLabel={T.remove} cancelLabel={T.cancel}
        onCancel={() => setRemoving(null)} onConfirm={remove}
      />
      {renaming && <RenameModal T={T} row={renaming} onClose={() => setRenaming(null)}
        onDone={() => { setRenaming(null); refresh(); qc.invalidateQueries({ queryKey: ["defects-names"] }); }}
        toast={toast} />}
      {ordering && <OrderModal T={T} tx={tx} rows={rows} onClose={() => setOrdering(false)}
        onChange={(ids) => api.put("/api/defects/rows/order", { cell_id: cellId, sku: skuId, defect_ids: ids })
          .then(refresh).catch((e) => toast.show(errText(T, e), "error"))} />}
    </>
  );
}

function RenameModal({ T, row, onClose, onDone, toast }) {
  const [name, setName] = useState(row.name);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = () => {
    setBusy(true);
    api.put(`/api/defects/names/${row.defect_id}`, { name })
      .then(() => { toast.show(T.saved, "success"); onDone(); })
      .catch((e) => setErr(errText(T, e)))
      .finally(() => setBusy(false));
  };
  return (
    <Modal open onClose={onClose} title={T.rename} subtitle={`${row.code} · ${row.name}`} dirty={name !== row.name}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={submit} loading={busy} disabled={!name.trim() || name.trim() === row.name}>{T.save}</Button>
      </>}>
      <FormField label={T.nameLabel} required error={err}>
        <input value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} maxLength={120}
          onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) submit(); }}
          className="w-full rounded-xl px-3 py-2 text-sm outline-none max-md:text-base"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }} />
      </FormField>
    </Modal>
  );
}

function OrderModal({ T, tx, rows, onClose, onChange }) {
  const [order, setOrder] = useState(rows.map((r) => r.defect_id));
  const byId = Object.fromEntries(rows.map((r) => [r.defect_id, r]));
  return (
    <Modal open onClose={onClose} title={T.orderTitle} footer={<Button onClick={onClose}>{T.done}</Button>}>
      <SortableList
        items={order.map((id) => ({ key: id, render: () => (
          <span className="flex items-center gap-2 min-w-0 py-1">
            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
              style={{ color: hueOf(byId[id].code), background: `${hueOf(byId[id].code)}1f` }}>{byId[id].code}</span>
            <span className="truncate text-sm">{tx(byId[id].name)}</span>
          </span>
        ) }))}
        label={(id) => fill(T.grip, { name: tx(byId[id]?.name || "") })}
        onChange={(keys) => { setOrder(keys); onChange(keys); }}
      />
    </Modal>
  );
}

// ── the week's Pareto ────────────────────────────────────────────────────────
function Pareto({ T, tx, num, q }) {
  const [mode, setMode] = usePersistentState("defects.pareto", "count");
  const [ref, width] = useElementWidth();
  const { chartTheme, gridColor, labelColor } = useChartTheme();
  const data = q.data;
  const dec = data?.sku?.decimals ?? 0;
  const bars = (data?.rows || []).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const sum = bars.reduce((s, r) => s + r.total, 0);
  const share = mode === "share";
  const values = bars.map((r) => (share ? Math.round((r.total * 1000) / sum) / 10 : r.total));
  // Upright, as on the paper, while every name fits under its bar; lying down
  // on a narrow card, where upright names would run into each other.
  const flat = width > 0 && width < 120 * Math.max(1, bars.length);
  const show = (v) => (share ? `${num(v, 1)}%` : num(v, dec));
  const top = Math.max(0, ...values);
  // Room above the tallest bar for its number; whole numbers get whole ticks
  // while they are few — never «0 1 1 2 2 3».
  const whole = share || dec === 0;
  const nice = niceRoof(top, whole);
  // A share never runs past 100%.
  const { roof, ticks } = share && nice.roof > 100 ? { roof: 100, ticks: 4 } : nice;

  const options = {
    chart: { type: "bar", toolbar: { show: false }, background: "transparent", animations: { speed: 250 }, fontFamily: "inherit" },
    theme: chartTheme,
    plotOptions: { bar: { horizontal: flat, distributed: true, borderRadius: 4,
      columnWidth: bars.length < 4 ? "26%" : "58%", barHeight: "62%", dataLabels: { position: flat ? "center" : "top" } } },
    colors: bars.map((r) => hueOf(r.code)),
    legend: { show: false },
    dataLabels: { enabled: true, formatter: show, offsetY: flat ? 0 : -22, style: { fontSize: "11px", fontWeight: 600, colors: [flat ? "#fff" : labelColor] } },
    xaxis: {
      categories: bars.map((r) => (flat ? `${r.code} ${tx(r.name)}` : [r.code, ...lines(tx(r.name))])),
      labels: { rotate: 0, trim: true, style: { colors: labelColor, fontSize: "11px" }, formatter: flat ? (v) => show(v) : undefined },
      axisBorder: { show: false }, axisTicks: { show: false },
      ...(flat ? { tickAmount: ticks } : {}),
    },
    yaxis: { decimalsInFloat: share ? 0 : dec,
      min: 0, max: roof, ...(!flat ? { tickAmount: ticks } : {}),
      labels: { style: { colors: labelColor, fontSize: "11px" }, formatter: flat ? undefined : (v) => show(v), maxWidth: 180 } },
    grid: { borderColor: gridColor, strokeDashArray: 3 },
    tooltip: { y: { formatter: show } },
  };

  return (
    <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={BarChart3} color="#3b82f6" title={T.pareto} subtitle={T.paretoSub}
        right={bars.length > 0 ? (
          <SegmentedToggle size="sm" value={mode} onChange={setMode}
            options={[["count", T.count], ["share", T.share]]} ariaLabel={T.pareto} />
        ) : null} />
      <div ref={ref} className="px-2 pb-3">
        {q.isLoading ? <SkeletonBlock className="h-64 rounded-xl mx-2" />
          : !bars.length ? (
            <EmptyState icon={PartyPopper} title={T.paretoEmpty} message="" showUploadLink={false} height="h-40" />
          ) : (
            <ReactApexChart key={`${flat}-${mode}`} type="bar" height={flat ? Math.max(180, 44 * bars.length + 40) : 300}
              options={options} series={[{ name: share ? T.share : T.count, data: values }]} />
          )}
      </div>
    </div>
  );
}

// ── the month: brak, produced and brak % day by day, and their pulse ─────────
function MonthCard({ T, num, pct, q, today, value, onChange }) {
  const [ref, width] = useElementWidth();
  const scRef = useRef(null);
  const { chartTheme, gridColor, labelColor } = useChartTheme();
  const data = q.data;
  const days = data?.days || [];
  const fig = data?.figures;
  const dec = data?.decimals ?? 0;
  const monthPct = fig?.total?.pct ?? null;
  const points = days.map((d) => fig?.days?.[d]?.pct ?? null);
  const any = points.some((v) => v != null);
  // Today's column in view when the month is wider than the card.
  useEffect(() => {
    const sc = scRef.current;
    const th = sc?.querySelector("[data-today='1']");
    if (!sc || !th || sc.scrollWidth <= sc.clientWidth) return;
    // Today whole, clear of the sticky «Oy», and the scroll snapped to a column
    // edge so no day shows half its number beside the names.
    const heads = [...sc.querySelectorAll("thead th")];
    const lead = heads[0].offsetWidth;
    const tail = heads[heads.length - 1].offsetWidth;
    const room = sc.scrollWidth - sc.clientWidth;
    const need = th.offsetLeft + th.offsetWidth + tail - sc.clientWidth;
    const edge = heads.slice(1, -1).map((h) => h.offsetLeft - lead).find((x) => x >= need && x <= room);
    sc.scrollLeft = edge ?? room;
  }, [data, today, width]);

  const options = {
    chart: { type: "line", toolbar: { show: false }, background: "transparent", zoom: { enabled: false }, animations: { speed: 250 }, fontFamily: "inherit" },
    theme: chartTheme,
    colors: [RATE_HUE],
    stroke: { width: 2.5, curve: "straight" },
    markers: { size: 3.5, strokeWidth: 0, hover: { size: 5 } },
    dataLabels: { enabled: false },
    xaxis: {
      categories: days.map((d) => String(Number(d.slice(8)))),
      tickAmount: ticksForWidth(width, days.length, 28, 31),
      labels: { rotate: 0, style: { colors: labelColor, fontSize: "11px" } },
      axisBorder: { show: false }, axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: { min: 0, forceNiceScale: true, labels: { style: { colors: labelColor, fontSize: "11px" }, formatter: (v) => pct(v) } },
    grid: { borderColor: gridColor, strokeDashArray: 3 },
    annotations: monthPct != null ? { yaxis: [{
      y: monthPct, borderColor: labelColor, strokeDashArray: 5,
      label: { text: fill(T.monthLine, { v: pct(monthPct) }), position: "left", textAnchor: "start", offsetX: 6,
        borderWidth: 0, style: { background: "transparent", color: labelColor, fontSize: "11px" } },
    }] } : {},
    tooltip: { x: { formatter: (_v, o) => ddmm(days[o.dataPointIndex] || "") }, y: { formatter: (v) => pct(v) } },
  };

  const row = (label, get, strong) => (
    <tr style={{ borderTop: "1px solid var(--border)" }}>
      <td className="px-3 py-2 font-semibold" style={{ ...STICKY_LEAD, color: strong ? "var(--text-1)" : "var(--text-2)" }}>{label}</td>
      {days.map((d) => (
        <td key={d} className={`px-1 py-2 text-center tabular-nums ${strong ? "font-semibold" : ""}`}
          style={{ background: d === today ? TODAY_BG : undefined }}>
          {d > (today || "") ? "" : get(fig?.days?.[d] || {})}
        </td>
      ))}
      <td className="px-2 py-2 text-center tabular-nums font-bold" style={STICKY_END}>{get(fig?.total || {})}</td>
    </tr>
  );

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={CalendarDays} color={RATE_HUE} title={T.monthTitle}
        right={value ? <DayStepper month value={value} onChange={onChange} max={today} /> : null} />
      {q.isLoading ? <div className="p-4"><SkeletonBlock className="h-64 rounded-xl" /></div>
        : q.isError ? <Failed T={T} onRetry={() => q.refetch()} /> : (
          <>
            <div ref={scRef} className="overflow-x-auto">
              <table className="text-xs whitespace-nowrap w-full [&_td:not(:last-child)]:border-r [&_th:not(:last-child)]:border-r [&_td]:border-[var(--border)] [&_th]:border-[var(--border)]"
                style={{ color: "var(--text-1)", minWidth: 140 + days.length * 44 + 76 }}>
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold" style={{ ...STICKY_LEAD, background: "var(--bg-inner)", color: "var(--text-3)" }} aria-hidden />
                    {days.map((d) => (
                      <th key={d} data-today={d === today ? "1" : undefined}
                        className="px-1 py-2 text-center font-semibold tabular-nums min-w-[44px]"
                        style={{ background: d === today ? TODAY_HEAD : "var(--bg-inner)", color: d === today ? "var(--brand-text)" : "var(--text-3)" }}>
                        {Number(d.slice(8))}
                      </th>
                    ))}
                    <th className="px-2 py-2 text-center font-semibold" style={{ ...STICKY_END, background: "var(--bg-inner)", color: "var(--text-2)" }}>{T.colMonth}</th>
                  </tr>
                </thead>
                <tbody>
                  {row(T.rowBrak, (f) => num(f.brak, dec), true)}
                  {row(T.rowFact, (f) => num(f.fact, dec))}
                  {row(T.rowPct, (f) => pct(f.pct), true)}
                </tbody>
              </table>
            </div>
            <div ref={ref} className="px-2 pt-2 pb-3" style={{ borderTop: "1px solid var(--border)" }}>
              {any ? (
                <ReactApexChart type="line" height={260} options={options}
                  series={[{ name: T.rowPct, data: points }]} />
              ) : (
                <EmptyState icon={CalendarDays} title={T.monthEmpty} message="" showUploadLink={false} height="h-40" />
              )}
            </div>
          </>
        )}
    </div>
  );
}
