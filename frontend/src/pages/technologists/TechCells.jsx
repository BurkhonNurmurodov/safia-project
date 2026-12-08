/**
 * «Texnologlar biriktiruvi» (/technologists/cells) — which technologist
 * answers for which cell. The operator's sheet is drawn by technologist; the
 * plant asks it by cell, so the page turns it inside out:
 *
 *   the answer first — how many of the cells in the загрузка have a
 *     technologist, the ones that have none (the card opens exactly them) and
 *     how the cells are shared out;
 *   then ONE register through two lenses — «Texnologlar» (each person, their
 *     shift, phone and cells, with a bar against the busiest) and
 *     «Yacheykalar» (each cell, its brigadir and its technologist).
 *
 * The plant, shift and brigadir filters narrow everything on the page; the
 * rest belong to the cells lens. Anybody holding the page reads; its manager
 * (`page.admin.technologists`) adds, edits, removes and ties.
 * `techCellsParts.jsx` holds the dialogs; docs/technologists.md.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Clock, Gauge, Microscope, Pencil, Plus, Scale, ShieldCheck, Trash2, UserRoundCheck, UserRoundPen, UserRoundX,
} from "lucide-react";
import Layout from "../../components/layout/Layout";
import ActionMenu from "../../components/ui/ActionMenu";
import Button from "../../components/ui/Button";
import CellLink from "../../components/ui/CellLink";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import KPICard from "../../components/ui/KPICard";
import SearchInput from "../../components/ui/SearchInput";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import TableCard, { EmptyRow, Th } from "../../components/ui/DataTable";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { useFactoryIn, useFactorySection } from "../../components/ui/FactorySelect";
import { FigureList, Meter } from "../../components/ui/Meter";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { useLang } from "../../context/LangContext";
import { factoryName, useFactory, inFactory } from "../../context/FactoryContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { LoadFailed } from "./techShared";
import {
  CellTechsModal, CountBar, offShift, PhoneLink, shiftsText, TEAL, TechCardModal, TechFace, TechFormModal, techShort,
} from "./techCellsParts";
import { API, errorText, fill, HUE, useT, useTechRefresh } from "./techUtil";

// «Zagruzka» as the cells register (/cells) draws it: a blue dot and «Ha», a
// hollow one and «Yo'q».
const LOAD_ON = "#3b82f6";
function LoadMark({ on, t }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" style={{ color: on ? "var(--text-2)" : "var(--text-3)" }}>
      <span aria-hidden="true" className="w-2 h-2 rounded-full flex-shrink-0"
        style={on ? { background: LOAD_ON } : { boxShadow: `inset 0 0 0 1.5px ${HUE.grey}` }} />
      {t(on ? "profile.zagruzka.on" : "profile.zagruzka.off")}
    </span>
  );
}

const fold = (s) => String(s || "").toLowerCase().trim();
const byText = (a, b) => a.localeCompare(b);

export default function TechCells() {
  const T = useT();
  const { t, lang } = useLang();
  const { tl } = useTranslit();
  const toast = useToast();
  const refresh = useTechRefresh();
  const [params, setParams] = useSearchParams();
  const view = params.get("v") === "cells" ? "cells" : "people";
  const openId = Number(params.get("t")) || null;
  const setParam = (key, value, replace = false) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value == null || value === "") next.delete(key);
    else next.set(key, String(value));
    return next;
  }, { replace });

  const q = useQuery({
    queryKey: ["tech", "staff"],
    queryFn: () => api.get(`${API}/staff`).then((r) => r.data),
    staleTime: 30_000,
  });
  const data = q.data;
  const loading = q.isLoading;
  const manager = !!data?.manager;

  // The scope — narrows the cards and both lenses.
  const { factories } = useFactory();
  const factory = useFactoryIn();
  const factorySection = useFactorySection();
  const [shiftPick, setShiftPick] = useState("");
  const [brigPick, setBrig] = useState("");
  // The cells lens' own filters.
  const [fTech, setFTech] = useState("");
  const [cover, setCover] = useState("");
  const [load, setLoad] = useState("");
  const [search, setSearch] = useState("");
  const [sortP, setSortP] = useState({ key: "cells", dir: "desc" });
  // The cells in the загрузка lead — they are the ones a technologist is owed to.
  const [sortC, setSortC] = useState({ key: "load", dir: "desc" });
  const [form, setForm] = useState(null);   // { tech? } — the add / edit dialog
  const [pick, setPick] = useState(null);   // a cell — its technologists dialog
  const [gone, setGone] = useState(null);   // the technologist being deleted
  const [delErr, setDelErr] = useState("");
  const [delBusy, setDelBusy] = useState(false);

  const cells = useMemo(() => data?.cells || [], [data]);
  const people = useMemo(() => data?.technologists || [], [data]);
  const cellById = useMemo(() => new Map(cells.map((c) => [c.id, c])), [cells]);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const shiftN = (n) => fill(T.tcShiftN, { n });

  // plant → shift → brigadir: each level's list is built under the ones above.
  const underPlant = useMemo(() => (factory == null ? cells : cells.filter((c) => inFactory(factory, c.factory_id))), [cells, factory]);
  const shiftOpts = useMemo(() => [...new Set(underPlant.map((c) => c.shift).filter((n) => n != null))].sort(), [underPlant]);
  // A pick the level above no longer offers reads as «all» — the control never
  // names a value the page cannot show.
  const shift = shiftOpts.includes(shiftPick) ? shiftPick : "";
  const underShift = useMemo(() => (shift === "" ? underPlant : underPlant.filter((c) => c.shift === shift)), [underPlant, shift]);
  const brigOpts = useMemo(() => {
    const seen = new Map();
    let none = false;
    for (const c of underShift) {
      if (c.unit_id == null) none = true;
      else if (!seen.has(c.unit_id)) seen.set(c.unit_id, tl(c.brigadir || ""));
    }
    const opts = [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => byText(a.label, b.label));
    return [{ value: "", label: T.tcAll }, ...opts, ...(none ? [{ value: "none", label: T.tcNoBrig }] : [])];
  }, [underShift, tl, T]);
  const brig = brigOpts.some((o) => o.value === brigPick) ? brigPick : "";
  // A new shift drops a brigadir it does not hold, for good — coming back to
  // «all» must not bring an old pick back with it.
  const setShift = (v) => {
    setShiftPick(v);
    if (v !== "" && brigPick !== "" && !underPlant.some((c) => c.shift === v
      && (brigPick === "none" ? c.unit_id == null : c.unit_id === brigPick))) setBrig("");
  };
  const scopeCells = useMemo(() => (brig === "" ? underShift
    : underShift.filter((c) => (brig === "none" ? c.unit_id == null : c.unit_id === brig))), [underShift, brig]);
  const scoped = factory != null || shift !== "" || brig !== "";

  // ── the answer first ───────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const inLoad = scopeCells.filter((c) => c.in_load);
    const covered = inLoad.filter((c) => c.technologists.length).length;
    const gapsBy = new Map();
    for (const c of inLoad) {
      if (!c.technologists.length) gapsBy.set(c.brigadir || "", (gapsBy.get(c.brigadir || "") || 0) + 1);
    }
    const gaps = [...gapsBy].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || byText(a.name, b.name));
    const per = new Map();
    let ties = 0;
    for (const c of scopeCells) {
      for (const id of c.technologists) { per.set(id, (per.get(id) || 0) + 1); ties += 1; }
    }
    const ranked = [...per].map(([id, n]) => ({ p: peopleById.get(id), n })).filter((r) => r.p)
      .sort((a, b) => b.n - a.n || byText(a.p.name, b.p.name));
    return {
      total: inLoad.length, covered, uncovered: inLoad.length - covered,
      pct: inLoad.length ? Math.round((covered * 100) / inLoad.length) : 0,
      gaps, ties, people: ranked.length, ranked,
    };
  }, [scopeCells, peopleById]);

  // The coverage one level down — by plant while every plant is on screen,
  // else by shift — so the headline says where it is weakest. Nothing once
  // the scope is down to one shift: the brigadirs are the next card's.
  const breakdown = useMemo(() => {
    const inLoad = scopeCells.filter((c) => c.in_load);
    const split = (keyOf) => {
      const by = new Map();
      for (const c of inLoad) {
        const key = keyOf(c) ?? "none";
        const e = by.get(key) || { key, total: 0, covered: 0 };
        e.total += 1;
        if (c.technologists.length) e.covered += 1;
        by.set(key, e);
      }
      return by;
    };
    if (factory == null || Array.isArray(factory)) {
      const by = split((c) => c.factory_id);
      if (by.size > 1) {
        return [...factories.filter((f) => by.has(f.id)).map((f) => ({ ...by.get(f.id), label: factoryName(f, lang) || f.code })),
          ...(by.has("none") ? [{ ...by.get("none"), label: T.tcNoBrig }] : [])];
      }
    }
    if (shift === "") {
      const by = split((c) => c.shift);
      if (by.size > 1) {
        return [...by.values()].sort((a, b) => (a.key === "none") - (b.key === "none") || a.key - b.key)
          .map((e) => ({ ...e, label: e.key === "none" ? T.tcNoBrig : fill(T.tcShiftN, { n: e.key }) }));
      }
    }
    return [];
  }, [scopeCells, factory, factories, shift, lang, T]);

  const gapRows = useMemo(() => {
    const row = (g) => ({ key: g.name || "none", label: g.name ? tl(g.name) : T.tcNoBrig, title: g.name ? tl(g.name) : T.tcNoBrig, value: g.n });
    if (stats.gaps.length <= 3) return stats.gaps.map(row);
    const rest = stats.gaps.slice(2);
    return [...stats.gaps.slice(0, 2).map(row),
      { key: "rest", label: fill(T.tcOthers, { n: rest.length }), value: rest.reduce((s, g) => s + g.n, 0) }];
  }, [stats.gaps, tl, T]);
  const loadRows = useMemo(() => {
    const top = stats.ranked[0];
    const low = stats.ranked[stats.ranked.length - 1];
    const row = (key, text, r) => ({ key, label: fill(text, { name: techShort(r.p, tl) }), title: tl(r.p.name), value: r.n });
    return [top && row("most", T.tcMost, top), low && low !== top && row("least", T.tcLeast, low)].filter(Boolean);
  }, [stats.ranked, tl, T]);
  const avg = stats.people
    ? (stats.ties / stats.people).toLocaleString(lang === "en" ? "en-US" : "ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : "—";

  // The gap card opens exactly its cells: the other lens, narrowed to them.
  const showGaps = () => {
    setFTech("");
    setCover("no");
    setLoad("yes");
    setSearch("");
    setParam("v", "cells", true);
  };
  const setView = (v) => { setSearch(""); setParam("v", v === "cells" ? "cells" : null, true); };

  // ── the two lenses ─────────────────────────────────────────────────────────
  const scopeIds = useMemo(() => new Set(scopeCells.map((c) => c.id)), [scopeCells]);
  const peopleRows = useMemo(() => {
    const needle = fold(search);
    const rows = [];
    for (const p of people) {
      const mine = p.cells.filter((id) => scopeIds.has(id)).map((id) => cellById.get(id));
      if (scoped && mine.length === 0) continue;
      const full = tl(p.name);
      const shown = techShort(p, tl);
      if (needle && !(fold(full).includes(needle) || fold(p.name).includes(needle)
        || (p.phone && p.phone.includes(needle.replace(/\D/g, "") || "~"))
        || mine.some((c) => fold(c.code).includes(needle)))) continue;
      rows.push({ p, shown, full, count: mine.length, other: mine.filter((c) => offShift(p, c)).length, shiftKey: p.shifts.join("") || "~" });
    }
    const dir = sortP.dir === "asc" ? 1 : -1;
    const cmp = {
      name: (a, b) => byText(a.shown, b.shown),
      shift: (a, b) => byText(a.shiftKey, b.shiftKey),
      cells: (a, b) => a.count - b.count,
      other: (a, b) => a.other - b.other,
    }[sortP.key];
    return rows.sort((a, b) => dir * cmp(a, b) || byText(a.shown, b.shown));
  }, [people, scopeIds, cellById, scoped, search, sortP, tl]);
  const maxCount = useMemo(() => peopleRows.reduce((m, r) => Math.max(m, r.count), 0), [peopleRows]);

  const cellRows = useMemo(() => {
    const needle = fold(search);
    const rows = [];
    for (const c of scopeCells) {
      if (fTech !== "" && !c.technologists.includes(fTech)) continue;
      if (cover === "yes" && !c.technologists.length) continue;
      if (cover === "no" && c.technologists.length) continue;
      if (cover === "two" && c.technologists.length < 2) continue;
      if (load === "yes" && !c.in_load) continue;
      if (load === "no" && c.in_load) continue;
      const techs = c.technologists.map((id) => peopleById.get(id)).filter(Boolean);
      const names = techs.map((p) => techShort(p, tl));
      const fulls = techs.map((p) => tl(p.name));
      const brigadir = c.brigadir ? tl(c.brigadir) : "";
      if (needle && !(fold(c.code).includes(needle) || fold(brigadir).includes(needle)
        || fulls.some((n) => fold(n).includes(needle)) || techs.some((p) => fold(p.name).includes(needle)))) continue;
      rows.push({ c, techs, names, brigadir, techKey: names.join(", ") });
    }
    const dir = sortC.dir === "asc" ? 1 : -1;
    const cmp = {
      code: (a, b) => byText(a.c.code, b.c.code),
      brig: (a, b) => byText(a.brigadir, b.brigadir),
      shift: (a, b) => (a.c.shift ?? 9) - (b.c.shift ?? 9),
      tech: (a, b) => byText(a.techKey, b.techKey),
      load: (a, b) => a.c.in_load - b.c.in_load,
    }[sortC.key];
    return rows.sort((a, b) => dir * cmp(a, b) || byText(a.c.code, b.c.code));
  }, [scopeCells, fTech, cover, load, search, sortC, peopleById, tl]);

  const onSort = (sort, setSort, firstDir = {}) => (key) => setSort(
    sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir[key] || "asc" });
  const sortPeople = onSort(sortP, setSortP, { cells: "desc", other: "desc" });
  const sortCells = onSort(sortC, setSortC, { load: "desc" });

  // ── filters ────────────────────────────────────────────────────────────────
  const narrowedBy = [factory != null ? factorySection?.display : null, shift !== "" ? shiftN(shift) : null].filter(Boolean).join(" · ");
  const techOpts = useMemo(() => [{ value: "", label: T.tcAll },
    ...people.map((p) => ({ value: p.id, label: techShort(p, tl), title: tl(p.name) })).sort((a, b) => byText(a.label, b.label))], [people, tl, T]);
  const coverOpts = [["", T.tcAll], ["yes", T.tcCoverYes], ["no", T.tcCoverNo], ["two", T.tcCoverTwo]];
  const loadOpts = [["", T.tcAll], ["yes", T.tcLoadYes], ["no", T.tcLoadNo]];
  // An option's label, whether the list is [value, label] pairs or objects.
  const labelOf = (opts, v) => {
    const o = opts.find((x) => (Array.isArray(x) ? x[0] : x.value) === v);
    return (Array.isArray(o) ? o[1] : o?.label) || "";
  };
  const inCells = view === "cells";
  const where = inCells ? T.tcGrpWhere : undefined;
  const sections = [
    factorySection && { ...factorySection, group: where },
    shiftOpts.length > 1 && {
      key: "shift", icon: Clock, label: T.tcColShift, group: where,
      active: shift !== "", display: shift !== "" ? shiftN(shift) : "", onClear: () => setShift(""),
      render: () => (
        <SegmentedToggle fill value={shift} onChange={setShift} ariaLabel={T.tcColShift}
          options={[["", T.tcAll], ...shiftOpts.map((n) => [n, shiftN(n)])]} />
      ),
    },
    {
      key: "brig", icon: ShieldCheck, label: T.tcColBrig, group: where, pinned: true,
      active: brig !== "", display: brig !== "" ? labelOf(brigOpts, brig) : "", onClear: () => setBrig(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} opts={brigOpts} value={brig} onChange={setBrig}
          note={narrowedBy ? fill(T.tcNarrowed, { by: narrowedBy, n: brigOpts.length - 1 }) : null} />
      ),
    },
    inCells && {
      key: "tech", icon: Microscope, label: T.tcColTech, group: T.tcGrpTie, pinned: true,
      active: fTech !== "", display: fTech !== "" ? labelOf(techOpts, fTech) : "", onClear: () => setFTech(""),
      render: ({ close } = {}) => <PickFilter searchable close={close} opts={techOpts} value={fTech} onChange={setFTech} />,
    },
    inCells && {
      key: "cover", icon: UserRoundCheck, label: T.tcFCover, group: T.tcGrpTie,
      active: cover !== "", display: cover !== "" ? labelOf(coverOpts, cover) : "", onClear: () => setCover(""),
      render: ({ close } = {}) => (
        <PickFilter close={close} opts={coverOpts.map(([value, label]) => ({ value, label }))} value={cover} onChange={setCover} />
      ),
    },
    inCells && {
      key: "load", icon: Gauge, label: T.tcFLoad, group: T.tcGrpTie,
      active: load !== "", display: load !== "" ? labelOf(loadOpts, load) : "", onClear: () => setLoad(""),
      render: () => <SegmentedToggle fill value={load} onChange={setLoad} ariaLabel={T.tcFLoad} options={loadOpts} />,
    },
  ].filter(Boolean);

  // ── writes ─────────────────────────────────────────────────────────────────
  const openTech = openId ? peopleById.get(openId) : null;
  const drop = async () => {
    setDelBusy(true);
    setDelErr("");
    try {
      await api.delete(`${API}/staff/${gone.id}`);
      setGone(null);
      refresh();
      toast.success(T.tcDeleted);
    } catch (e) {
      setDelErr(errorText(T, e));
    } finally {
      setDelBusy(false);
    }
  };
  const personMenu = (p) => (manager ? (
    <ActionMenu label={tl(p.name)} items={[
      { key: "edit", label: T.edit, icon: Pencil, onSelect: () => setForm({ tech: p }) },
      { key: "del", label: T.del, icon: Trash2, tone: "danger", onSelect: () => { setDelErr(""); setGone(p); } },
    ]} />
  ) : null);
  const cellMenu = (c) => (manager ? (
    <ActionMenu label={c.code} items={[
      { key: "pick", label: T.tcPick, icon: UserRoundPen, onSelect: () => setPick(c) },
    ]} />
  ) : null);
  const blank = <span className="block w-8 h-8" />;

  // A cell's technologists: face and short name each, on ONE line of one
  // height whether the cell has two of them or nobody.
  const techNames = (row) => (
    <span className="flex items-center gap-x-3 h-6 min-w-0">
      {row.techs.length ? row.techs.map((p, i) => (
        <span key={p.id} className="inline-flex items-center gap-1.5 min-w-0">
          <TechFace tech={p} size={22} />
          <button type="button" className="cell-link text-left truncate" title={tl(p.name)}
            onClick={(e) => { e.stopPropagation(); setParam("t", p.id); }}>
            {row.names[i]}
          </button>
        </span>
      )) : (
        <span title={row.c.in_load ? T.tcNoTechHint : undefined}
          style={{ color: row.c.in_load ? "var(--status-warn)" : "var(--text-3)" }}>{T.tcNoTech}</span>
      )}
    </span>
  );

  const skeleton = (cols) => Array.from({ length: 8 }).map((_, i) => (
    <tr key={i}>{Array.from({ length: cols }).map((__, j) => (
      <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-20" /></td>
    ))}</tr>
  ));
  const nothing = (cols, text) => (
    <EmptyRow colSpan={cols}><span className="text-sm" style={{ color: "var(--text-3)" }}>{text}</span></EmptyRow>
  );
  const phoneEmpty = (text) => <div className="px-4 py-10 text-center text-sm" style={{ color: "var(--text-3)" }}>{text}</div>;
  const phoneLoading = (
    <div className="px-4 py-3 space-y-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonBlock key={i} className="h-9 w-full" />)}</div>
  );
  const count = (text, n) => (
    <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{loading ? " " : fill(text, { n })}</span>
  );
  const peopleEmpty = people.length === 0 ? T.tcNoPeople : T.tcNoMatch;

  const toolbar = (placeholder) => (
    <>
      {/* The search first — it keeps its place when the lens changes. */}
      <SearchInput value={search} onChange={setSearch} placeholder={placeholder} className="w-full sm:w-64" />
      <FilterPanel sections={sections} />
    </>
  );

  const loadingVal = <SkeletonBlock className="h-8 max-sm:h-7 w-14" />;
  const gapHue = stats.uncovered > 0 ? HUE.yellow : HUE.green;

  return (
    <Layout title={t("nav.techCells")}>
      {q.isError ? <LoadFailed onRetry={q.refetch} /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <KPICard className="col-span-2" size="lg" label={T.tcCovered} icon={UserRoundCheck}
              color={loading ? HUE.grey : TEAL} valueColor="var(--text-1)"
              value={loading ? loadingVal : stats.total ? `${stats.pct}%` : "—"}>
              <Meter value={loading ? 0 : stats.pct} color={TEAL} height={8}
                label={loading ? undefined : fill(T.tcCoveredSub, { n: stats.covered, total: stats.total })} />
              <div className="mt-2 text-[11px]" style={{ color: "var(--text-3)" }}>
                {loading ? " " : stats.total ? fill(T.tcCoveredSub, { n: stats.covered, total: stats.total }) : T.tcCoveredNone}
              </div>
              {breakdown.length > 0 && (
                <div className="mt-3.5 grid gap-x-6 gap-y-2.5 max-sm:!grid-cols-1"
                  style={{ gridTemplateColumns: `repeat(${Math.min(breakdown.length, 3)}, minmax(0, 1fr))` }}>
                  {breakdown.map((b) => (
                    <div key={b.key} className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2 text-[11px] mb-1.5">
                        <span className="truncate" style={{ color: "var(--text-2)" }}>{b.label}</span>
                        <span className="flex-shrink-0 font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{b.covered} / {b.total}</span>
                      </div>
                      <Meter value={Math.round((b.covered * 100) / b.total)} color={TEAL} height={4}
                        label={`${b.label}: ${b.covered} / ${b.total}`} />
                    </div>
                  ))}
                </div>
              )}
            </KPICard>
            <KPICard label={T.tcUncovered} icon={UserRoundX}
              color={loading ? HUE.grey : gapHue}
              valueColor={loading ? undefined : stats.uncovered > 0 ? "var(--status-warn)" : "var(--text-1)"}
              value={loading ? loadingVal : stats.uncovered}
              sub={loading ? " " : stats.uncovered > 0 ? T.tcUncoveredSub : T.tcUncoveredZero}
              pressable onValueClick={!loading && stats.uncovered > 0 ? showGaps : undefined}>
              <FigureList rows={loading ? [] : gapRows} empty={" "} />
            </KPICard>
            <KPICard label={T.tcLoad} icon={Scale} color={loading ? HUE.grey : "#6366f1"} valueColor="var(--text-1)"
              value={loading ? loadingVal : avg} unit={loading || !stats.people ? undefined : T.tcLoadUnit}
              sub={loading ? " " : fill(T.tcLoadSub, { people: stats.people, ties: stats.ties })}>
              <FigureList rows={loading ? [] : loadRows} empty={loading ? " " : T.tcNobody} />
            </KPICard>
          </div>

          {/* The lens and, beside it, the one action over the whole register —
              off the table's toolbar, which is left to finding. A phone keeps
              the «+» and reads its label to a screen reader. */}
          <div className="mb-3 flex items-center gap-2">
            <SegmentedToggle asTabs value={view} onChange={setView} ariaLabel={T.tcView}
              options={[["people", T.tcTabPeople], ["cells", T.tcTabCells]]} />
            {manager && (
              <Button size="lg" className="ml-auto flex-shrink-0" icon={<Plus size={15} />} title={T.tcAdd}
                onClick={() => setForm({})}>
                <span className="max-sm:sr-only">{T.tcAdd}</span>
              </Button>
            )}
          </div>

          {view === "people" ? (
            <TableCard toolbar={toolbar(T.tcSearchPeople)} footer={count(T.tcShownPeople, peopleRows.length)}
              mobileMaxHeight="none"
              mobile={loading ? phoneLoading : peopleRows.length === 0 ? phoneEmpty(peopleEmpty) : (
                <div>
                  {peopleRows.map(({ p, shown, full, count: n, other }, i) => (
                    <div key={p.id} role="button" tabIndex={0} onClick={() => setParam("t", p.id)}
                      onKeyDown={(e) => { if (e.key === "Enter") setParam("t", p.id); }}
                      className="press flex items-center gap-3 pl-4 pr-2 py-3 cursor-pointer"
                      style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                      {/* Three lines on every row — name, shift, phone — so the
                          rows are one height whatever a person has on file. */}
                      <TechFace tech={p} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate" title={full}>{shown}</div>
                        <div className="mt-1 text-xs truncate" style={{ color: "var(--text-3)" }}>
                          <span className="tabular-nums">{T.tcColShift}: {shiftsText(p.shifts)}</span>
                          {other > 0 && <span style={{ color: "var(--status-warn)" }}> · {T.tcColOther}: {other}</span>}
                        </div>
                        <div className="mt-1 text-xs"><PhoneLink phone={p.phone} icon /></div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="text-base font-semibold tabular-nums leading-none">{n}</div>
                        <div className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>{T.tcLoadUnit}</div>
                      </div>
                      {manager && <div className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>{personMenu(p)}</div>}
                    </div>
                  ))}
                </div>
              )}>
              <thead>
                <tr>
                  <Th label={T.tcColTech} k="name" sort={sortP} onSort={sortPeople} />
                  <Th label={T.tcColShift} k="shift" sort={sortP} onSort={sortPeople} />
                  <Th label={T.tcColPhone} />
                  <Th label={T.tcColCells} k="cells" sort={sortP} onSort={sortPeople} cls="w-[32%]" />
                  <Th label={T.tcColOther} k="other" sort={sortP} onSort={sortPeople} hint={T.tcOtherHint} align="right" />
                  {manager && <Th label={<span className="sr-only">{T.edit}</span>} cls="w-12" />}
                </tr>
              </thead>
              <tbody>
                {loading ? skeleton(manager ? 6 : 5) : peopleRows.length === 0 ? nothing(manager ? 6 : 5, peopleEmpty)
                  : peopleRows.map(({ p, shown, full, count: n, other }) => (
                    <tr key={p.id} className="cursor-pointer" onClick={() => setParam("t", p.id)}>
                      <td className="px-3 py-1.5 max-w-[280px]">
                        <span className="flex items-center gap-2.5 min-w-0">
                          <TechFace tech={p} size={28} />
                          <button type="button" className="font-medium text-left truncate" title={full}>{shown}</button>
                        </span>
                      </td>
                      <td className="px-3 py-2 tabular-nums" style={{ color: p.shifts.length ? "var(--text-1)" : "var(--text-4)" }}>{shiftsText(p.shifts)}</td>
                      <td className="px-3 py-2"><PhoneLink phone={p.phone} /></td>
                      <td className="px-3 py-2">
                        <CountBar value={n} max={maxCount} label={`${shown}: ${fill(T.tcCellsN, { n })}`} />
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums" title={other ? T.tcOtherHint : undefined}
                        style={{ color: other ? "var(--status-warn)" : "var(--text-4)", fontWeight: other ? 600 : 400 }}>
                        {other || "—"}
                      </td>
                      {manager && <td className="px-1 py-1 w-12" onClick={(e) => e.stopPropagation()}>{personMenu(p) || blank}</td>}
                    </tr>
                  ))}
              </tbody>
            </TableCard>
          ) : (
            <TableCard toolbar={toolbar(T.tcSearchCells)} footer={count(T.tcShownCells, cellRows.length)}
              mobileMaxHeight="none"
              mobile={loading ? phoneLoading : cellRows.length === 0 ? phoneEmpty(T.tcNoMatch) : (
                <div>
                  {cellRows.map((row, i) => (
                    <div key={row.c.id} className="flex items-center gap-3 pl-4 pr-2 py-3"
                      style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <CellLink id={row.c.id} className="font-mono font-semibold text-sm flex-shrink-0">{row.c.code}</CellLink>
                          <span className="truncate text-xs" style={{ color: "var(--text-3)" }}>
                            {[row.brigadir || T.tcNoBrig, row.c.shift != null ? shiftN(row.c.shift) : null].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                        <div className="mt-1 text-sm">{techNames(row)}</div>
                        {row.techs.some((p) => p.phone) && (
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                            {row.techs.filter((p) => p.phone).map((p) => <PhoneLink key={p.id} phone={p.phone} icon />)}
                          </div>
                        )}
                      </div>
                      {manager && <div className="flex-shrink-0">{cellMenu(row.c)}</div>}
                    </div>
                  ))}
                </div>
              )}>
              <thead>
                <tr>
                  <Th label={T.tcColCell} k="code" sort={sortC} onSort={sortCells} />
                  <Th label={T.tcColBrig} k="brig" sort={sortC} onSort={sortCells} />
                  <Th label={T.tcColShift} k="shift" sort={sortC} onSort={sortCells} />
                  <Th label={t("admin.profiles.colZagruzka")} k="load" sort={sortC} onSort={sortCells} />
                  <Th label={T.tcColTech} k="tech" sort={sortC} onSort={sortCells} />
                  <Th label={T.tcColPhone} />
                  {manager && <Th label={<span className="sr-only">{T.tcPick}</span>} cls="w-12" />}
                </tr>
              </thead>
              <tbody>
                {loading ? skeleton(manager ? 7 : 6) : cellRows.length === 0 ? nothing(manager ? 7 : 6, T.tcNoMatch)
                  : cellRows.map((row) => (
                    <tr key={row.c.id}>
                      <td className="px-3 py-2"><CellLink id={row.c.id} className="font-mono font-semibold">{row.c.code}</CellLink></td>
                      <td className="px-3 py-2 max-w-[240px] truncate" title={row.brigadir || undefined}
                        style={row.brigadir ? undefined : { color: "var(--text-4)" }}>{row.brigadir || "—"}</td>
                      <td className="px-3 py-2 tabular-nums" style={row.c.shift != null ? undefined : { color: "var(--text-4)" }}>{row.c.shift ?? "—"}</td>
                      <td className="px-3 py-2"><LoadMark on={row.c.in_load} t={t} /></td>
                      <td className="px-3 py-1.5 max-w-[340px]">{techNames(row)}</td>
                      <td className="px-3 py-2 max-w-[260px] truncate">
                        {row.techs.some((p) => p.phone)
                          ? row.techs.filter((p) => p.phone).map((p, i) => (
                            <span key={p.id}>{i > 0 && ", "}<PhoneLink phone={p.phone} /></span>
                          ))
                          : <span style={{ color: "var(--text-4)" }}>—</span>}
                      </td>
                      {manager && <td className="px-1 py-1 w-12">{cellMenu(row.c) || blank}</td>}
                    </tr>
                  ))}
              </tbody>
            </TableCard>
          )}
        </>
      )}

      {openTech && !form && (
        <TechCardModal tech={openTech} cellById={cellById} manager={manager}
          onClose={() => setParam("t", null)}
          onEdit={() => { setParam("t", null, true); setForm({ tech: openTech }); }} />
      )}
      {form && data && <TechFormModal tech={form.tech} board={data} toast={toast} onClose={() => setForm(null)} />}
      {pick && <CellTechsModal cell={pick} people={people} toast={toast} onClose={() => setPick(null)} />}
      {gone && (
        <ConfirmDialog tone="danger" title={T.tcDelTitle} confirmLabel={T.del} loading={delBusy} error={delErr}
          message={fill(T.tcDelMsg, { name: tl(gone.name), n: gone.cells.length })}
          onCancel={() => setGone(null)} onConfirm={drop} />
      )}
      {toast.node}
    </Layout>
  );
}
