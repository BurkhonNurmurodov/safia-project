import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { HelpCircle, Users, Clock3, Stethoscope, CheckCircle2, CalendarCheck, CalendarX2, FileSpreadsheet } from "lucide-react";
import Layout from "../components/layout/Layout";
import { FilterPanel } from "../components/ui/ColumnFilter";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import TableCard, { Th, EmptyRow, nextSort } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import ActionMenu from "../components/ui/ActionMenu";
import DateRangePicker from "../components/ui/DateRangePicker";
import FormField from "../components/ui/FormField";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import useIsMobile from "../hooks/useIsMobile";
import { PersonLink } from "../components/people/peopleUtil";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import api from "../utils/api";
import { exportXlsx } from "../utils/exportXlsx";
import { useTranslit } from "../utils/transliterate";
import { day, dayLong, dayShort, fill, useMedCheckT } from "./medCheckText";
import { useMedAppT } from "./medcheck/medAppText";
import { CodeChip, MedAvatar, MedTile, useMedNames, useMedScope } from "./medcheck/medShared";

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
// The list's order: the clicked column, then urgency (rank → go-by day → name).
// Shared by the table and the Excel file, so the file reads like the screen.
function arrange(list, sort) {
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
}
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
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast();
  const TA = useMedAppT();
  const [params] = useSearchParams();
  const [tile, setTile] = useState(null);
  // «Bugun»'s «Ro'yxat» link opens the «Sanasi yo'q» view (`?v=none`).
  const [view, setView] = useState(() => (params.get("v") === "none" ? "none" : "dated"));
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

  // ── the filter zone: the «Liderlar» pages' chain — plant → shift → brigadir
  //    → leader → cell (pages/medcheck/medShared.jsx, shared by the app's four
  //    screens and remembered across them). ──
  const scope = useMedScope(cells, units);
  const { sections, shift, unit, lead, cell } = scope;
  const clearAll = () => { scope.clear(); setTile(null); setQ(""); };

  // ── the view: workers with a date in Verifix, or without one ──
  const anyDated = rows.some(hasDate);
  const anyNoDate = rows.some((r) => !hasDate(r));
  const both = anyDated && anyNoDate;
  const noDate = both ? view === "none" : anyNoDate && !anyDated;
  const pickView = (v) => { setView(v); setTile(null); };

  // ── the rows in scope (filters), counted by the tiles; then the tile and the search ──
  const inScope = useMemo(() => rows.filter((r) => scope.covers(r.cell)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, cells, shift, unit, lead, cell]);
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

  // Surname + given name; the patronymic only where two workers read alike.
  const names = useMedNames(rows);
  const keyed = useMemo(() => scoped.map((r) => ({
    r,
    name: names[r.id]?.name || tl(r.name),
    full: names[r.id]?.full || tl(r.name),
    code: r.cell != null ? String(cells[r.cell]?.code ?? "") : "",
    find: `${r.name} ${names[r.id]?.full || tl(r.name)} ${cells[r.cell]?.code ?? ""}`.toLowerCase(),
    go: r.go || "",
    exp: r.exp || "",
    rank: (noDate ? RANK_NODATE : RANK)[r.state] ?? 9,
  })), [scoped, cells, tl, noDate, names]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = keyed.filter((k) => (noDate || !tile || TILE_OF(k.r) === tile) && (!needle || k.find.includes(needle)));
    return arrange(list, sort);
  }, [keyed, tile, q, sort, noDate]);

  const resetKey = JSON.stringify([shift, unit, lead, cell, tile, q.trim(), sort, query, noDate]);
  useEffect(() => { setPage(1); }, [resetKey]);
  const pages = Math.max(1, Math.ceil(shown.length / SIZE));
  const cur = Math.min(page, pages);
  const pageRows = shown.slice((cur - 1) * SIZE, cur * SIZE);
  const anyMark = rows.some((r) => r.mark);
  const cols = (anyMark ? 6 : 5) - (noDate ? 2 : 0);
  const onSort = (k) => setSort((s) => nextSort(s, k));

  // ── Excel (2026-12-21): the list as it stands, or everybody — the page asks
  //    whenever something narrows the list; the server writes the ids it is
  //    sent, in this order, and only those the viewer reaches. ──
  const { lang } = useLang();
  const [ask, setAsk] = useState(false);
  const [exporting, setExporting] = useState(null);
  const [xlErr, setXlErr] = useState("");
  const narrowing = [
    both && { key: "view", label: T.xl.view, value: noDate ? T.vNoDate : T.vDated },
    ...sections.filter((x) => x && x.active && !x.static).map((x) => ({ key: x.key, label: x.label, value: x.display })),
    !noDate && tile && { key: "tile", label: T.xl.tile,
      value: tile === "red" ? T.tNone : tile === "late" ? T.tLate : fill(T.tSoon, { n: B?.warn_days ?? 5 }) },
    q.trim() && { key: "q", label: T.xl.search, value: `«${q.trim()}»` },
  ].filter(Boolean);
  // «Everyone» crosses a plant pick too, so it reads the board without one.
  const plantPicked = sections.some((x) => x?.key === "factory" && x.active && !x.static);
  const allBoard = useQuery({
    queryKey: ["med-check-board", NO_PARAMS],
    queryFn: () => api.get("/api/med-check/board").then((r) => r.data),
    enabled: ask && plantPicked,
  });
  const allB = plantPicked ? allBoard.data : B;
  const allOrder = () => {
    const cmap = allB?.cells || {};
    const key = (r, nd) => ({ r, name: names[r.id]?.name || tl(r.name),
      code: r.cell != null ? String(cmap[r.cell]?.code ?? "") : "",
      go: r.go || "", exp: r.exp || "", rank: (nd ? RANK_NODATE : RANK)[r.state] ?? 9 });
    const list = allB?.rows || [];
    return [...arrange(list.filter(hasDate).map((r) => key(r, false)), sort),
      ...arrange(list.filter((r) => !hasDate(r)).map((r) => key(r, true)), sort)].map((k) => k.r.id);
  };
  const runExport = async (which) => {
    const ids = which === "all" ? allOrder() : shown.map((k) => k.r.id);
    setExporting(which);
    setXlErr("");
    try {
      const went = await exportXlsx("/api/med-check/export.xlsx",
        { body: { ids, lang }, fallbackName: "tibbiy-korik.xlsx" });
      setAsk(false);
      toast(went === "telegram" ? T.xl.sentTg : T.xl.saved, "success");
    } catch {
      if (which === "plain") toast(T.xl.fail, "error");
      else setXlErr(T.xl.fail);
    } finally {
      setExporting(null);
    }
  };
  const onExcel = () => {
    if (narrowing.length) { setXlErr(""); setAsk(true); } else runExport("plain");
  };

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

  // the design's tiles: a dot and the label, the count, its note — each one a
  // filter of the list (`on` while it is)
  const tileProps = (k, label, sub, color, dot) => ({
    label, sub, value: counts[k], unit: T.people, on: tile === k, compact: phone,
    ink: counts[k] ? color : phone ? undefined : "var(--text-3)", dot: counts[k] ? dot : "var(--text-4)",
    ariaLabel: fill(T.tileAria, { label, n: counts[k] }),
    onClick: () => setTile((t) => (t === k ? null : k)),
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
  const placeOf = (r) => <CodeChip id={r.cell} code={cells[r.cell]?.code} />;
  const avatar = (r, name, size) => <MedAvatar r={r} name={name} size={size} />;
  // «Bugun»: a worker sent to the clinic today from the floor card (the plan
  // of days ahead went with «Klinika rejasi» on 2026-12-21).
  const planOf = (r) => (r.plan?.date && !r.visit && r.plan.date === today ? TA.inPlan : null);

  return (
    <Layout title={T.title} subtitle={TA.tWorkers}>
      <div className="space-y-3">
        {/* the day and the reading it is drawn from, the method one tap away */}
        <div className="flex items-center justify-between gap-3 min-h-[20px]">
          <p className="m-0 text-xs sm:text-[13px] truncate min-w-0" style={{ color: "var(--text-3)" }}>
            {today ? dayLong(today, T) : " "}
            {B?.at && <span className="max-sm:hidden">{` · ${fill(T.fresh, { at: new Date(B.at).toTimeString().slice(0, 5) })}`}</span>}
          </p>
          <button type="button" onClick={() => setHow(true)}
            className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium flex-shrink-0" style={{ color: "var(--brand-text)" }}>
            <HelpCircle size={15} aria-hidden />{T.how}
          </button>
        </div>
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
          <SearchInput value={q} onChange={setQ} placeholder={T.search} className="w-56 max-sm:flex-1 max-sm:min-w-[160px] max-sm:w-auto" />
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
                      ? fill(T.calmNext, { name: names[nearest.id]?.name || tl(nearest.name), date: dayShort(nearest.go, T), n: nearest.dgo })
                      : T.calmNone}
                  </div>
                </div>
              </div>
            ) : (
              <div className={phone ? "grid grid-cols-3 gap-2" : "grid gap-4"}
                style={phone ? undefined : { gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
                <MedTile {...tileProps("red", T.tNone, T.tNoneSub, "var(--status-bad)", "#ef4444")} />
                <MedTile {...tileProps("late", T.tLate, T.tLateSub, "var(--status-bad)", "#ef4444")} />
                <MedTile {...tileProps("soon", soonLabel, fill(T.tSoonNext, { when: whenSoon }), "var(--status-warn)", "#eab308")} />
              </div>
            )}

            <div>
              <TableCard icon={Stethoscope} title={T.listTitle}
                right={(
                  // The list's own export, beside its count — the toolbar above
                  // keeps its room for the filters and their chips.
                  <span className="inline-flex items-center gap-3">
                    <span className="tabular-nums">{fill(T.count, { n: shown.length })}</span>
                    <Button size="sm" variant="secondary" icon={<FileSpreadsheet size={14} />}
                      loading={exporting === "plain"} disabled={!!exporting} onClick={onExcel}>Excel</Button>
                  </span>
                )}
                mobileUntil="md"
                mobile={(
                  <ul>
                    {pageRows.map(({ r, name, full }) => (
                      <li key={r.id} className="flex items-center gap-3 pl-4 pr-1.5 py-2.5"
                        style={{ borderTop: "1px solid var(--border)" }}>
                        {avatar(r, name, 32)}
                        <div className="min-w-0 flex-1" title={full}>
                          <div className="flex items-baseline justify-between gap-3">
                            <PersonLink employeeId={r.id} className="text-sm font-medium truncate min-w-0"
                              style={{ color: "var(--text-1)" }}>{name}</PersonLink>
                            {!(noDate && r.state === "none") && (
                              <span className="text-xs flex-shrink-0 max-w-[55%] min-w-0 flex"><Status r={r} T={T} short /></span>
                            )}
                          </div>
                          <div className="mt-1 flex items-baseline justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                            <span className="truncate min-w-0">{planOf(r) || statusLine(r)}</span>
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
                  {pageRows.map(({ r, name, full }) => (
                    <tr key={r.id}>
                      <td className="px-3 py-1.5 font-medium max-w-[280px]" title={full}>
                        <div className="flex items-center gap-2.5 min-w-0">
                          {avatar(r, name, 28)}
                          <PersonLink employeeId={r.id} className="truncate min-w-0">{name}</PersonLink>
                        </div>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{placeOf(r)}</td>
                      {!noDate && (
                        <td className="px-3 py-2 tabular-nums"
                          style={{ color: r.go && (RED.has(r.state) || r.state === "waiting" || r.state === "noresult") ? "var(--text-3)" : "var(--text-1)" }}>
                          {day(r.go, T)}
                          {planOf(r) && <span className="ml-1.5 text-xs" style={{ color: "var(--brand-text)" }}>· {planOf(r)}</span>}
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
        <Modal open onClose={() => setMarkFor(null)} title={T.markTitle}
          subtitle={`${names[markFor.id]?.full || tl(markFor.name)} · ${cells[markFor.cell]?.code ?? ""}`}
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
          message={fill(T.unmarkMsg, { name: names[unmarkFor.id]?.name || tl(unmarkFor.name) })}
          confirmLabel={T.unmarkOk} cancelLabel={T.cancel}
          loading={unmark.isPending} error={unmarkErr || null}
          onCancel={() => setUnmarkFor(null)} onConfirm={() => unmark.mutate(unmarkFor.id)} />
      )}
      {ask && (
        <Modal open onClose={() => setAsk(false)} title={T.xl.askTitle} icon={FileSpreadsheet}
          dismissable={!exporting}
          footer={(
            <>
              <Button variant="secondary" disabled={!!exporting} onClick={() => setAsk(false)}>{T.cancel}</Button>
              <Button variant="secondary" disabled={!!exporting || !allB?.rows}
                loading={exporting === "all" || (plantPicked && allBoard.isLoading)}
                onClick={() => runExport("all")}>
                {allB?.rows ? fill(T.xl.all, { n: allB.rows.length }) : T.xl.allBare}
              </Button>
              <Button variant="primary" disabled={!!exporting || !shown.length} loading={exporting === "filtered"}
                onClick={() => runExport("filtered")}>{fill(T.xl.filtered, { n: shown.length })}</Button>
            </>
          )}>
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{T.xl.askSub}</p>
          <dl className="rounded-xl px-4 py-1" style={{ background: "var(--bg-inner)" }}>
            {narrowing.map((f, i) => (
              <div key={f.key} className="flex items-baseline justify-between gap-4 py-2 text-sm"
                style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                <dt className="flex-shrink-0" style={{ color: "var(--text-3)" }}>{f.label}</dt>
                <dd className="font-medium truncate min-w-0 text-right" title={typeof f.value === "string" ? f.value : undefined}
                  style={{ color: "var(--text-1)" }}>{f.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs" style={{ color: "var(--text-3)" }}>{both ? T.xl.allNoteBoth : T.xl.allNote}</p>
          {xlErr && <p role="alert" className="text-xs font-medium" style={{ color: "var(--status-bad)" }}>{xlErr}</p>}
        </Modal>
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
