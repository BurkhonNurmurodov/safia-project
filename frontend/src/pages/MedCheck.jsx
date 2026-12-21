import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HelpCircle, Users, LayoutGrid, UserCog, Clock3, MapPin, Stethoscope, CheckCircle2, CalendarCheck, CalendarX2 } from "lucide-react";
import Layout from "../components/layout/Layout";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import KPICard from "../components/ui/KPICard";
import TableCard, { Th, EmptyRow, nextSort } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import ActionMenu from "../components/ui/ActionMenu";
import DateRangePicker from "../components/ui/DateRangePicker";
import FormField from "../components/ui/FormField";
import CellLink from "../components/ui/CellLink";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import useIsMobile from "../hooks/useIsMobile";
import { PersonLink } from "../components/people/peopleUtil";
import { useFactoryParams } from "../context/FactoryContext";
import api from "../utils/api";
import { useTranslit } from "../utils/transliterate";
import { day, dayLong, dayShort, fill, useMedCheckT } from "./medCheckText";

/**
 * «Tibbiy ko'rik» — when each worker must go for the medical check
 * (services/med_check.py, docs/med-check.md).
 *
 * Insight: an expiry date says when it is too late; a leader needs the day
 * the worker must GO, because the clinic's result takes up to two weeks.
 * Concept: the go-by day is the page's clock. Rows are sorted by it, the
 * status reads it in days, and three tiles name the exceptions — expired,
 * late, due within five days — each one filtering the table. When nobody is
 * due, the tiles give way to one calm line naming the nearest date.
 *
 * Workers with NO date in Verifix have no clock to read, so they stand apart
 * behind the «Sanasi bor · Sanasi yo'q» switch (the operator, 2026-12-21: they
 * drowned the list). Their own view is the list alone — no tiles, no date
 * columns — and its only status is the «Klinikaga bordi» mark.
 */

const NO_PARAMS = {};
const NO_F = { shift: null, units: [], cells: [], where: null };
const SIZE = 50;
const RED = new Set(["none", "expired"]);
const LATE = new Set(["late", "noresult"]);
const BAD = new Set(["none", "expired", "late", "noresult"]);
// The three tiles split the rows that need someone's attention: no valid
// check today (whatever the row says — a worker back from the clinic still may
// not work until the result is in Verifix), then late, then due soon.
const TILE_OF = (r) => (!r.valid ? "red" : LATE.has(r.state) ? "late" : r.state === "soon" ? "soon" : null);
const RANK = { none: 0, expired: 1, noresult: 2, late: 3, soon: 4, ok: 5, waiting: 6 };
// The «Sanasi yo'q» view: a worker who went and heard nothing first.
const RANK_NODATE = { noresult: 0, none: 1, waiting: 2 };
const hasDate = (r) => !!r.next;
const FAR = "9999-12-31";

const ink = (state) =>
  BAD.has(state) ? "var(--status-bad)" : state === "soon" ? "var(--status-warn)" : "var(--text-3)";

function Status({ r, T, short = false, quiet = false }) {
  const s = r.state;
  // In the «Sanasi yo'q» view every row has no date; saying so on each is noise.
  if (quiet && s === "none") return <span style={{ color: "var(--text-4)" }}>—</span>;
  let text;
  if (s === "expired") text = T.st.expired;
  else if (s === "none") text = short ? T.st.noneShort : T.st.none;
  else if (s === "waiting") text = short ? T.st.waitingShort : fill(T.st.waiting, { date: dayShort(r.visit?.date, T) });
  else if (s === "noresult") text = short ? T.st.noresultShort : fill(T.st.noresult, { date: dayShort(r.visit?.date, T) });
  else if (s === "late") text = fill(T.st.late, { n: -r.dgo });
  else if (r.dgo === 0) text = T.st.last;
  else text = fill(T.st.left, { n: r.dgo });
  const strong = BAD.has(s) || s === "soon";
  return (
    <span className={`inline-flex items-center gap-2 min-w-0 max-w-full ${strong ? "font-semibold" : ""} ${s === "waiting" ? "italic" : ""}`}
      style={{ color: ink(s) }}>
      <span className="w-[7px] h-[7px] rounded-full flex-shrink-0" style={{ background: "currentColor" }} aria-hidden />
      <span className="truncate">{text}</span>
    </span>
  );
}

/** The «Ko'rik tugaydi» cell: the day, and how near it is once the go-by day has passed. */
function Ends({ r, T }) {
  if (!r.exp) return <span style={{ color: "var(--text-4)" }}>—</span>;
  const ended = !r.valid;
  const near = !ended && r.dgo != null && r.dgo < 0;
  return (
    <span>
      <span style={{ color: ended ? "var(--status-bad)" : "var(--text-2)" }}>{day(r.exp, T)}</span>
      {ended && <span className="ml-1.5 font-semibold" style={{ color: "var(--status-bad)" }}>· {T.ended}</span>}
      {near && <span className="ml-1.5" style={{ color: "var(--status-bad)" }}>· {fill(T.expLeft, { n: r.dexp })}</span>}
    </span>
  );
}

export default function MedCheck() {
  const T = useMedCheckT();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast();
  const [f, setF] = useState(NO_F);
  const [tile, setTile] = useState(null);
  const [view, setView] = useState("dated");
  const phone = useIsMobile();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState({ key: "go", dir: "asc" });
  const [page, setPage] = useState(1);
  const [how, setHow] = useState(false);
  const [markFor, setMarkFor] = useState(null);
  const [visitDay, setVisitDay] = useState("");
  const [markErr, setMarkErr] = useState("");
  const [unmarkFor, setUnmarkFor] = useState(null);
  const [unmarkErr, setUnmarkErr] = useState("");

  const query = useFactoryParams(NO_PARAMS);
  const board = useQuery({
    queryKey: ["med-check-board", query],
    queryFn: () => api.get("/api/med-check/board", { params: query }).then((r) => r.data),
    placeholderData: (prev) => prev,
    refetchInterval: 10 * 60 * 1000,
  });
  const B = board.data;
  const cells = B?.cells || {};
  const units = B?.units || {};
  const rows = B?.rows || [];
  const today = B?.today;

  // ── the filter zone: plant → shift → brigadir → cell, and «in a cell or not» ──
  const unitList = useMemo(() => Object.values(units).sort((a, b) => (a.name || "").localeCompare(b.name || "")), [units]);
  const cellList = useMemo(() => Object.values(cells).sort((a, b) => String(a.code).localeCompare(String(b.code))), [cells]);
  const shifts = useMemo(() => [...new Set(cellList.map((c) => c.shift).filter((s) => s != null))].sort(), [cellList]);
  const hasNoCell = rows.some((r) => r.cell == null);
  const hasCell = rows.some((r) => r.cell != null);
  const unitsIn = (shift) => unitList.filter((u) => shift == null || u.shift === shift);
  const cellsIn = (shift, us) => cellList.filter((c) => (shift == null || c.shift === shift) && (!us.length || us.includes(c.unit)));
  const unitName = (id) => tl(units[id]?.name || "—");
  const cellCode = (id) => cells[id]?.code || String(id);
  const setShift = (shift) => setF((s) => {
    const us = s.units.filter((id) => unitsIn(shift).some((u) => u.id === id));
    return { ...s, shift, units: us, cells: s.cells.filter((id) => cellsIn(shift, us).some((c) => c.id === id)) };
  });
  const setUnits = (us) => setF((s) => ({ ...s, units: us, cells: s.cells.filter((id) => cellsIn(s.shift, us).some((c) => c.id === id)) }));
  const factorySection = useFactorySection();
  const unitOpts = unitsIn(f.shift);
  const cellOpts = cellsIn(f.shift, f.units);
  const shiftLabel = (v) => fill(T.shiftN, { n: v });
  const sections = [
    factorySection && { ...factorySection, group: T.grpWhere },
    shifts.length > 1 && {
      key: "shift", icon: Clock3, label: T.fShift, group: T.grpWhere, active: f.shift != null,
      display: f.shift != null ? shiftLabel(f.shift) : "", onClear: () => setShift(null),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={f.shift ?? "__all__"}
          opts={[{ value: "__all__", label: T.all }, ...shifts.map((v) => ({ value: v, label: shiftLabel(v) }))]}
          onChange={(v) => setShift(v === "__all__" ? null : v)} />
      ),
    },
    unitList.length > 1 && {
      key: "units", icon: UserCog, label: T.fUnit, group: T.grpWhere, active: f.units.length > 0,
      display: f.units.map(unitName).join(", "), onClear: () => setUnits([]),
      render: () => (
        <OptsFilter searchable opts={unitOpts.map((u) => u.id)} sel={f.units} labelOf={unitName} onChange={setUnits}
          note={f.shift != null ? `${shiftLabel(f.shift)} · ${unitOpts.length}` : null} />
      ),
    },
    cellList.length > 1 && {
      key: "cells", icon: LayoutGrid, label: T.fCell, group: T.grpWhere, active: f.cells.length > 0,
      display: f.cells.map(cellCode).join(", "), onClear: () => setF((s) => ({ ...s, cells: [] })),
      render: () => (
        <OptsFilter searchable opts={cellOpts.map((c) => c.id)} sel={f.cells} labelOf={cellCode}
          onChange={(cs) => setF((s) => ({ ...s, cells: cs }))}
          note={f.units.length ? `${f.units.map(unitName).join(", ")} · ${cellOpts.length}`
            : f.shift != null ? `${shiftLabel(f.shift)} · ${cellOpts.length}` : null} />
      ),
    },
    hasNoCell && hasCell && {
      key: "where", icon: MapPin, label: T.fWhere, group: T.grpWhere, active: f.where != null,
      display: f.where === "in" ? T.inCells : f.where === "none" ? T.noCell : "",
      onClear: () => setF((s) => ({ ...s, where: null })),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={f.where ?? "__all__"}
          opts={[{ value: "__all__", label: T.all }, { value: "in", label: T.inCells }, { value: "none", label: T.noCell }]}
          onChange={(v) => setF((s) => ({ ...s, where: v === "__all__" ? null : v }))} />
      ),
    },
  ].filter(Boolean);
  const clearAll = () => { setF(NO_F); setTile(null); setQ(""); };

  // ── the view: workers with a date in Verifix, or without one ──
  const anyDated = rows.some(hasDate);
  const anyNoDate = rows.some((r) => !hasDate(r));
  const both = anyDated && anyNoDate;
  const noDate = both ? view === "none" : anyNoDate && !anyDated;
  const pickView = (v) => { setView(v); setTile(null); };

  // ── the rows in scope (filters), counted by the tiles; then the tile and the search ──
  const inScope = useMemo(() => rows.filter((r) => {
    const c = r.cell != null ? cells[r.cell] : null;
    if (f.where === "in" && !c) return false;
    if (f.where === "none" && c) return false;
    if (f.shift != null && c?.shift !== f.shift) return false;
    if (f.units.length && !(c && f.units.includes(c.unit))) return false;
    if (f.cells.length && !(c && f.cells.includes(c.id))) return false;
    return true;
  }), [rows, cells, f]);
  const viewCount = useMemo(() => {
    const n = { dated: 0, none: 0 };
    for (const r of inScope) n[hasDate(r) ? "dated" : "none"] += 1;
    return n;
  }, [inScope]);
  const scoped = useMemo(() => inScope.filter((r) => hasDate(r) !== noDate), [inScope, noDate]);
  const counts = useMemo(() => {
    const n = { red: 0, late: 0, soon: 0 };
    for (const r of scoped) { const k = TILE_OF(r); if (k) n[k] += 1; }
    return n;
  }, [scoped]);
  const soonNext = useMemo(() => {
    const ds = scoped.filter((r) => r.state === "soon").map((r) => r.dgo);
    return ds.length ? Math.min(...ds) : null;
  }, [scoped]);
  const calm = counts.red + counts.late + counts.soon === 0;
  const nearest = useMemo(() => {
    let best = null;
    for (const r of scoped) if (r.state === "ok" && (!best || r.dgo < best.dgo)) best = r;
    return best;
  }, [scoped]);

  const keyed = useMemo(() => scoped.map((r) => ({
    r,
    name: tl(r.name),
    code: r.cell != null ? String(cells[r.cell]?.code ?? "") : "",
    find: `${r.name} ${tl(r.name)} ${r.cell != null ? cells[r.cell]?.code ?? "" : ""}`.toLowerCase(),
    go: r.go || "",
    exp: r.exp || "",
    rank: (noDate ? RANK_NODATE : RANK)[r.state] ?? 9,
  })), [scoped, cells, tl, noDate]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = keyed.filter((k) => (noDate || !tile || TILE_OF(k.r) === tile) && (!needle || k.find.includes(needle)));
    const byUrgency = (a, b) => a.rank - b.rank || (a.go || FAR).localeCompare(b.go || FAR) || a.name.localeCompare(b.name);
    if (!sort) return list.sort(byUrgency);
    const m = sort.dir === "asc" ? 1 : -1;
    const cmp = {
      name: (a, b) => a.name.localeCompare(b.name),
      cell: (a, b) => (a.code ? 0 : 1) - (b.code ? 0 : 1) || a.code.localeCompare(b.code, undefined, { numeric: true }),
      go: (a, b) => a.go.localeCompare(b.go),
      state: (a, b) => a.rank - b.rank || (a.r.dgo ?? -1e9) - (b.r.dgo ?? -1e9),
      exp: (a, b) => a.exp.localeCompare(b.exp),
    }[sort.key];
    return list.sort((a, b) => m * cmp(a, b) || byUrgency(a, b));
  }, [keyed, tile, q, sort, noDate]);

  const resetKey = JSON.stringify([f, tile, q.trim(), sort, query, noDate]);
  useEffect(() => { setPage(1); }, [resetKey]);
  const pages = Math.max(1, Math.ceil(shown.length / SIZE));
  const cur = Math.min(page, pages);
  const pageRows = shown.slice((cur - 1) * SIZE, cur * SIZE);
  const anyMark = rows.some((r) => r.mark);
  const cols = (anyMark ? 6 : 5) - (noDate ? 2 : 0);
  const onSort = (k) => setSort((s) => nextSort(s, k));

  // ── «Klinikaga bordi» ──
  const errOf = (e) => {
    const raw = e?.response?.data?.detail_raw ?? e?.response?.data?.detail;
    const code = raw && typeof raw === "object" ? raw.code : null;
    return T.err[code] || T.err.other;
  };
  const openMark = (r) => { setMarkFor(r); setVisitDay(r.visit?.date || today || ""); setMarkErr(""); };
  const mark = useMutation({
    mutationFn: ({ id, date }) => api.post("/api/med-check/visit", { employee_id: id, date }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["med-check-board"] });
      setMarkFor(null);
      toast(T.marked, "success");
    },
    onError: (e) => setMarkErr(errOf(e)),
  });
  const unmark = useMutation({
    mutationFn: (id) => api.delete(`/api/med-check/visit/${encodeURIComponent(id)}`).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["med-check-board"] });
      setUnmarkFor(null);
      toast(T.unmarked, "success");
    },
    onError: (e) => setUnmarkErr(errOf(e)),
  });
  const menu = (r) => (r.mark ? [
    !r.visit && { key: "mark", label: T.mark, icon: CalendarCheck, onSelect: () => openMark(r) },
    r.visit && { key: "remark", label: T.reMark, icon: CalendarCheck, onSelect: () => openMark(r) },
    r.visit && { key: "unmark", label: T.unmark, icon: CalendarX2, tone: "danger",
                 onSelect: () => { setUnmarkFor(r); setUnmarkErr(""); } },
  ] : []);
  const minVisit = useMemo(() => {
    if (!today) return null;
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 60);
    return d.toISOString().slice(0, 10);
  }, [today]);

  // ── the page ──
  let body = null;
  if (board.isLoading) {
    body = (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-[104px] rounded-xl" />)}
        </div>
        <SkeletonBlock className="h-96 rounded-2xl" />
      </div>
    );
  } else if (board.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => board.refetch()}>{T.retry}</Button>} />;
  } else if (!B.ready) {
    body = <EmptyState icon={Clock3} title={T.notReady} message={T.notReadyMsg} showUploadLink={false} height="h-72" />;
  } else if (!rows.length) {
    body = <EmptyState icon={Users} title={T.nobody} message={T.nobodyMsg} showUploadLink={false} height="h-72" />;
  }

  const tileProps = (k, label, sub, color) => ({
    label, sub: <span className="max-sm:hidden">{sub}</span>, value: counts[k], unit: T.people, pressable: true, selected: tile === k,
    valueColor: counts[k] ? color : undefined,
    ariaLabel: fill(T.tileAria, { label, n: counts[k] }),
    onValueClick: () => setTile((t) => (t === k ? null : k)),
  });
  const whenSoon = soonNext == null ? T.tSoonNone
    : soonNext === 0 ? T.today : soonNext === 1 ? T.tomorrow
    : day(scoped.find((r) => r.state === "soon" && r.dgo === soonNext)?.go, T);
  const soonLabel = fill(T.tSoon, { n: B?.warn_days ?? 5 });

  const statusLine = (r) => {
    if (r.state === "none") return noDate ? "\u00a0" : T.mNone;
    if (r.state === "waiting") return fill(T.mWait, { visit: dayShort(r.visit?.date, T), by: dayShort(r.result_by, T) });
    if (r.state === "noresult") return fill(T.mNoResult, { visit: dayShort(r.visit?.date, T), n: B?.result_days ?? 14 });
    if (!r.valid) return fill(T.mEnded, { exp: day(r.exp, T) });
    return fill(T.mGo, { go: day(r.go, T), exp: day(r.exp, T) });
  };
  const placeOf = (r) => (r.cell != null
    ? <CellLink id={r.cell}>{cells[r.cell]?.code}</CellLink>
    : <span style={{ color: "var(--text-3)" }}>{r.place ? tx(r.place) : T.noCell}</span>);

  return (
    <Layout title={T.title}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {both && !body && (
            // On a phone the switch takes a row of its own, so the search keeps its width.
            <SegmentedToggle asTabs fill={phone} value={noDate ? "none" : "dated"} onChange={pickView}
              options={[
                { value: "dated", title: T.vDatedTitle,
                  label: <>{T.vDated} <span className="tabular-nums opacity-70 ml-1">{viewCount.dated}</span></> },
                { value: "none", title: T.vNoDateTitle,
                  label: <>{T.vNoDate} <span className="tabular-nums opacity-70 ml-1">{viewCount.none}</span></> },
              ]} />
          )}
          <FilterPanel sections={sections} />
          <SearchInput value={q} onChange={setQ} placeholder={T.search} className="w-56 max-sm:flex-1 max-sm:w-auto" />
          <div className="ml-auto flex items-center gap-3 min-w-0">
            <span className="text-xs truncate max-sm:hidden" style={{ color: "var(--text-3)" }}>
              {today ? dayLong(today, T) : " "}
              {B?.at ? ` · ${fill(T.fresh, { at: new Date(B.at).toTimeString().slice(0, 5) })}` : ""}
            </span>
            <Button size="lg" variant="ghost" onClick={() => setHow(true)} icon={<HelpCircle size={15} />}
              aria-label={T.how} className="flex-shrink-0">
              <span className="hidden sm:inline">{T.how}</span>
            </Button>
          </div>
        </div>

        {body ?? (
          <>
            {noDate ? null : calm ? (
              <div className="rounded-xl p-4 flex items-start gap-3"
                style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <span className="grid place-items-center w-8 h-8 rounded-lg flex-shrink-0"
                  style={{ background: "rgba(34,197,94,0.12)", color: "var(--status-ok)" }}>
                  <CheckCircle2 size={17} aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold" style={{ color: "var(--text-1)" }}>{T.calm}</div>
                  <div className="text-xs mt-0.5" style={{ color: "var(--text-3)" }}>
                    {nearest
                      ? fill(T.calmNext, { name: tl(nearest.name), date: dayShort(nearest.go, T), n: nearest.dgo })
                      : T.calmNone}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <KPICard {...tileProps("red", T.tNone, T.tNoneSub, "var(--status-bad)")} />
                <KPICard {...tileProps("late", T.tLate, T.tLateSub, "var(--status-bad)")} />
                <KPICard {...tileProps("soon", soonLabel, fill(T.tSoonNext, { when: whenSoon }), "var(--status-warn)")} />
              </div>
            )}

            <div>
              <TableCard icon={Stethoscope} title={T.listTitle}
                right={<span className="tabular-nums">{fill(T.count, { n: shown.length })}</span>}
                mobileUntil="md"
                mobile={(
                  <ul>
                    {pageRows.map(({ r, name }) => (
                      <li key={r.id} className="flex items-center gap-2 pl-4 pr-1.5 py-2.5"
                        style={{ borderTop: "1px solid var(--border)" }}>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-3">
                            <PersonLink employeeId={r.id} className="text-sm font-medium truncate min-w-0"
                              style={{ color: "var(--text-1)" }}>{name}</PersonLink>
                            {!(noDate && r.state === "none") && (
                              <span className="text-xs flex-shrink-0 max-w-[55%] min-w-0 flex"><Status r={r} T={T} short /></span>
                            )}
                          </div>
                          <div className="mt-1 flex items-baseline justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                            <span className="truncate min-w-0">{statusLine(r)}</span>
                            <span className="flex-shrink-0 tabular-nums">{placeOf(r)}</span>
                          </div>
                        </div>
                        {anyMark && <ActionMenu items={menu(r)} label={fill(T.rowMenu, { name })} />}
                      </li>
                    ))}
                    {!pageRows.length && (
                      <li className="px-4 py-10 text-center" style={{ borderTop: "1px solid var(--border)" }}>
                        <div className="text-sm" style={{ color: "var(--text-3)" }}>{T.noMatch}</div>
                        <Button size="md" variant="secondary" className="mt-3" onClick={clearAll}>{T.clearAll}</Button>
                      </li>
                    )}
                  </ul>
                )}>
                <thead>
                  <tr>
                    <Th label={T.col.person} k="name" sort={sort} onSort={onSort} />
                    <Th label={T.col.cell} k="cell" sort={sort} onSort={onSort} />
                    {!noDate && <Th label={T.col.go} k="go" sort={sort} onSort={onSort} />}
                    <Th label={T.col.state} k="state" sort={sort} onSort={onSort} />
                    {!noDate && <Th label={T.col.exp} k="exp" sort={sort} onSort={onSort} />}
                    {anyMark && <Th label="" cls="w-10" />}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map(({ r, name }) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-medium max-w-[260px] truncate" title={name}>
                        <PersonLink employeeId={r.id}>{name}</PersonLink>
                      </td>
                      <td className="px-3 py-2 tabular-nums max-w-[200px] truncate"
                        title={r.cell == null && r.place ? tx(r.place) : undefined}>{placeOf(r)}</td>
                      {!noDate && (
                        <td className="px-3 py-2 tabular-nums"
                          style={{ color: r.go && (RED.has(r.state) || r.state === "waiting" || r.state === "noresult") ? "var(--text-3)" : "var(--text-1)" }}>
                          {day(r.go, T)}
                        </td>
                      )}
                      <td className="px-3 py-2 max-w-[260px]"><Status r={r} T={T} quiet={noDate} /></td>
                      {!noDate && <td className="px-3 py-2 tabular-nums"><Ends r={r} T={T} /></td>}
                      {anyMark && (
                        <td className="px-1 py-1 text-center">
                          <ActionMenu items={menu(r)} label={fill(T.rowMenu, { name })} />
                        </td>
                      )}
                    </tr>
                  ))}
                  {!pageRows.length && (
                    <EmptyRow colSpan={cols}>
                      <div className="text-sm" style={{ color: "var(--text-3)" }}>{T.noMatch}</div>
                      <Button size="md" variant="secondary" className="mt-3" onClick={clearAll}>{T.clearAll}</Button>
                    </EmptyRow>
                  )}
                </tbody>
              </TableCard>
              <Pagination page={cur} pageCount={pages} total={shown.length} pageSize={SIZE} onPage={setPage} />
            </div>
          </>
        )}
      </div>

      {markFor && (
        <Modal open onClose={() => setMarkFor(null)} title={T.markTitle} subtitle={tl(markFor.name)}
          icon={CalendarCheck} dismissable={!mark.isPending}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setMarkFor(null)}>{T.cancel}</Button>
              <Button variant="primary" loading={mark.isPending} disabled={!visitDay}
                onClick={() => mark.mutate({ id: markFor.id, date: visitDay })}>{T.save}</Button>
            </>
          )}>
          <FormField label={T.visitDay} required error={markErr || undefined}
            hint={fill(T.markHint, { n: B?.result_days ?? 14 })}>
            <DateRangePicker single weekday dateFrom={visitDay} dateTo={visitDay}
              setDateFrom={(d) => { setVisitDay(d); setMarkErr(""); }} setDateTo={() => {}}
              min={minVisit} max={today} triggerClassName="px-3 py-2 text-sm" />
          </FormField>
          {markFor.visit?.by && (
            <div className="text-xs" style={{ color: "var(--text-3)" }}>{fill(T.markBy, { name: tl(markFor.visit.by) })}</div>
          )}
        </Modal>
      )}
      {unmarkFor && (
        <ConfirmDialog tone="danger" title={T.unmarkTitle}
          message={fill(T.unmarkMsg, { name: tl(unmarkFor.name) })}
          confirmLabel={T.unmarkOk} cancelLabel={T.cancel}
          loading={unmark.isPending} error={unmarkErr || null}
          onCancel={() => setUnmarkFor(null)} onConfirm={() => unmark.mutate(unmarkFor.id)} />
      )}
      {how && (
        <Modal open onClose={() => setHow(false)} title={T.howTitle} icon={HelpCircle}
          footer={<Button variant="secondary" onClick={() => setHow(false)}>{T.close}</Button>}>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-2)" }}>{T.howLead}</p>
          <div className="rounded-xl px-4 py-3" style={{ background: "var(--bg-inner)" }}>
            <div className="text-[11px] uppercase tracking-widest mb-2" style={{ color: "var(--text-3)" }}>{T.howExample}</div>
            <ol className="space-y-1.5">
              {T.howSteps.map(([d, text, tone], i) => (
                <li key={i} className="flex items-baseline gap-3 text-sm">
                  <span className="w-14 flex-shrink-0 tabular-nums font-medium" style={{ color: "var(--text-1)" }}>{d}</span>
                  <span className={tone === "gap" ? "italic text-xs" : ""} style={{ color: {
                    warn: "var(--status-warn)", bad: "var(--status-bad)", ok: "var(--status-ok)",
                    brand: "var(--brand-text)", gap: "var(--text-3)",
                  }[tone] }}>{text}</span>
                </li>
              ))}
            </ol>
          </div>
          <dl className="space-y-3 text-sm">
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
