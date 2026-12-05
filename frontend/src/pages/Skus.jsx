import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Package, Layers, ShieldCheck, LayoutGrid, UserX, CircleDot, AlertTriangle } from "lucide-react";
import Layout from "../components/layout/Layout";
import KPICard from "../components/ui/KPICard";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { Meter, SplitBar, SplitLegend } from "../components/ui/Meter";
import TableCard, { Th, EmptyRow } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import { useFactorySection } from "../components/ui/FactorySelect";
import CellLink from "../components/ui/CellLink";
import GroupBadge from "../components/ui/GroupBadge";
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useFilters } from "../context/FilterContext";
import { useFactoryParams } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { usePersistentState } from "../hooks/usePersistentState";
import { useTranslit } from "../utils/transliterate";
import { latinFold } from "../utils/latinCode";
import { fill } from "../components/plan/planUtil";
import api from "../utils/api";

// «SKUlar» (/skus, 2026-12-02) — who answers for an SKU (backend
// services/skus.py, docs/production-catalog.md «SKUlar»). Concept: a
// directory read left to right — the SKU → the cell that makes it → that
// cell's «Egasi» → the brigadir; the two gaps (an SKU no cell makes, a cell
// with no owner) counted on top and one tap from their rows. A row is one SKU
// in one cell, so an SKU three cells make is three rows, side by side by name.

const PAGE = 50;
const SKU_HUE = "#f97316";      // the SKU's hue — /cells/:id «Mahsulotlar» wears it too
const CODED = "#3b82f6";
const CODELESS = "#a855f7";
const NO_ROWS = [];

// `pkey` is the person's profile key — their photo is the avatar where they
// have one (`ProfileAvatar` looks it up), their initials where they do not.
function Person({ raw, shown, pkey }) {
  return (
    <span className="flex items-center gap-2 min-w-0">
      <ProfileAvatar name={shown} colorKey={raw} profileKey={pkey || undefined} size={22} className="flex-shrink-0" />
      <span className="truncate" title={shown}>{shown}</span>
    </span>
  );
}

export default function Skus() {
  const { t } = useLang();
  const { tl, tx, lang } = useTranslit();
  const navigate = useNavigate();
  const { ready, shift, setShift } = useFilters();
  const factorySection = useFactorySection();
  const params = useFactoryParams(useMemo(() => ({}), []));
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["skus", params],
    queryFn: () => api.get("/api/skus", { params }).then((r) => r.data),
    enabled: ready,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const loading = isPending;
  // A failed first load is its own state: grey cards, never «all set».
  const failed = isError && !data;
  const dim = loading || failed;
  const failedBox = (
    <EmptyState tone="danger" icon={AlertTriangle} title={t("error.title")} message="" showUploadLink={false}
      height="h-44" action={<Button variant="secondary" onClick={() => refetch()}>{t("error.reload")}</Button>} />
  );

  const [search, setSearch] = useState("");
  const [brigSel, setBrigSel] = usePersistentState("skus_brig", "");
  const [gap, setGap] = usePersistentState("skus_gap", "");
  const [sort, setSort] = usePersistentState("skus_sort", { key: "name", dir: "asc" });
  const onSort = (k) =>
    setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" } : { key: k, dir: "asc" }));

  // Every SKU × place as one row, names resolved once.
  const rows = useMemo(() => {
    if (!data) return NO_ROWS;
    const out = [];
    for (const s of data.skus) {
      for (const p of s.places) {
        const c = p.cell != null ? data.cells[p.cell] : null;
        const u = data.units[p.unit] || {};
        const owner = c?.owner_id ? data.people[c.owner_id] : null;
        out.push({
          id: `${s.key}|${p.cell ?? `u${p.unit}:${p.wc}`}`, key: s.key, sap: s.sap,
          name: tx(s.name), cellId: p.cell, cell: c, wc: p.wc,
          unit: p.unit, unitShift: u.shift, sup: u.name || "", supShown: tl(u.name || ""),
          supKey: p.unit ? `supervisor:${p.unit}` : null,
          owner, ownerShown: owner ? tl(owner) : "",
          ownerKey: owner ? `leader:${c.owner_id}` : null,
        });
      }
    }
    for (const r of out) {
      r.find = latinFold(`${r.sap || ""} ${r.name} ${r.cell?.code || ""} ${r.wc} ${r.ownerShown} ${r.supShown}`);
    }
    return out;
  }, [data, tl, tx, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── scope: plant (server) → shift → brigadir ─────────────────────────────
  const brigOpts = useMemo(() => {
    const seen = new Map();
    for (const r of rows) if (!shift || r.unitShift === shift) seen.set(r.unit, r.supShown);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, label]) => ({ value: String(id), label }));
  }, [rows, shift]);
  // A pick the shift no longer offers reads as «all» — never a control naming
  // a brigadir the page cannot show.
  const brig = brigOpts.some((o) => o.value === brigSel) ? brigSel : "";
  const scoped = useMemo(() => rows.filter((r) =>
    (!shift || r.unitShift === shift) && (!brig || String(r.unit) === brig)), [rows, shift, brig]);

  // The cards count the scope, never the search or their own gap pick.
  const stats = useMemo(() => {
    const keys = new Map();
    const noCell = new Set(), noOwner = new Set(), cells = new Set(), units = new Set();
    for (const r of scoped) {
      keys.set(r.key, !!r.sap);
      units.add(r.unit);
      if (!r.cellId) noCell.add(r.key);
      else { cells.add(r.cellId); if (!r.owner) noOwner.add(r.key); }
    }
    let coded = 0;
    for (const v of keys.values()) if (v) coded += 1;
    return { total: keys.size, coded, noCell: noCell.size, noOwner: noOwner.size, cells: cells.size, units: units.size };
  }, [scoped]);

  const visible = useMemo(() => {
    const q = latinFold(search.trim());
    const list = scoped.filter((r) =>
      (gap !== "cell" || !r.cellId) && (gap !== "owner" || (r.cellId && !r.owner)) && (!q || r.find.includes(q)));
    const val = {
      sap: (r) => r.sap || "", name: (r) => r.name, cell: (r) => r.cell?.code || "",
      owner: (r) => r.ownerShown, sup: (r) => r.supShown,
    }[sort.key] || ((r) => r.name);
    const keyed = list.map((r) => [val(r), r]);
    const dir = sort.dir === "desc" ? -1 : 1;
    // Punctuation ignored: «# ПФ Торт…» sorts under П, not ahead of every name.
    const coll = new Intl.Collator(undefined, { numeric: true, ignorePunctuation: true });
    keyed.sort((a, b) => (coll.compare(a[0], b[0]) || coll.compare(a[1].name, b[1].name)) * dir);
    return keyed.map((x) => x[1]);
  }, [scoped, search, gap, sort]);

  // The page belongs to the filters it was turned under: new filters, page 1;
  // a refetch keeps it.
  const fkey = JSON.stringify([params, shift, brig, gap, search, sort]);
  const [pageAt, setPageAt] = useState({ at: fkey, v: 1 });
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE));
  const page = Math.min(pageAt.at === fkey ? pageAt.v : 1, pageCount);
  const pageRows = visible.slice((page - 1) * PAGE, page * PAGE);
  const open = (r) => navigate(`/skus/view?k=${encodeURIComponent(r.key)}`);

  const gapOpts = [["", t("filter.all")], ["cell", t("skus.kpiNoCell")], ["owner", t("skus.kpiNoOwner")]];
  const sections = [
    ...(factorySection ? [factorySection] : []),
    {
      key: "shift", icon: Layers, label: t("filter.shift"),
      active: shift != null, display: shift != null ? `S${shift}` : "",
      onClear: () => setShift(null),
      render: () => (
        <SegmentedToggle fill value={shift} onChange={setShift}
          options={[[null, t("filter.all")], [1, "S1"], [2, "S2"]]} />
      ),
    },
    {
      key: "brig", icon: ShieldCheck, label: t("admin.profiles.colSupervisor"), pinned: true,
      active: brig !== "", display: brigOpts.find((o) => o.value === brig)?.label || "",
      onClear: () => setBrigSel(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={brig} onChange={setBrigSel}
          opts={[{ value: "", label: t("admin.profiles.cellFilterAllBrigadirs") }, ...brigOpts]}
          note={shift ? fill(t("plan.narrowedBy"), { x: `${t("filter.shift")} ${shift}`, n: brigOpts.length }) : null} />
      ),
    },
    {
      key: "gap", icon: CircleDot, label: t("skus.state"),
      active: gap !== "", display: gapOpts.find((o) => o[0] === gap)?.[1] || "",
      onClear: () => setGap(""),
      render: () => <SegmentedToggle fill value={gap} onChange={setGap} options={gapOpts} />,
    },
  ];

  // ── the answer first: how many SKUs, then the two gaps ───────────────────
  const loadingVal = <SkeletonBlock className="h-8 max-sm:h-7 w-14" />;
  const pct = (n) => (stats.total ? Math.round((n * 100) / stats.total) : 0);
  const split = [
    { key: "coded", label: t("skus.sapCoded"), value: stats.coded, color: CODED },
    { key: "codeless", label: t("skus.codeless"), value: stats.total - stats.coded, color: CODELESS },
  ];
  const gaps = [
    { key: "cell", label: t("skus.kpiNoCell"), icon: LayoutGrid, value: stats.noCell },
    { key: "owner", label: t("skus.kpiNoOwner"), icon: UserX, value: stats.noOwner },
  ];

  // `link` off inside the phone card, which is itself a button.
  const cellOf = (r, link = true) => (r.cellId ? (
    <span className="inline-flex items-center gap-1.5 font-mono font-semibold" style={{ color: "var(--text-1)" }}>
      {link ? <CellLink id={r.cellId}>{r.cell.code}</CellLink> : r.cell.code}
      <GroupBadge group={r.cell.group} />
    </span>
  ) : (
    <span style={{ color: "var(--status-warn)" }} title={r.wc}>{t("skus.noCell")}</span>
  ));
  const ownerOf = (r) => (r.owner ? <Person raw={r.owner} shown={r.ownerShown} pkey={r.ownerKey} />
    : r.cellId ? <span style={{ color: "var(--status-warn)" }}>{t("skus.noOwner")}</span> : null);

  const mobile = loading ? (
    <div className="grid gap-3">
      {[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-[112px] w-full rounded-2xl" />)}
    </div>
  ) : (
    <div className="grid gap-3">
      {failed && <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>{failedBox}</div>}
      {!failed && pageRows.length === 0 && (
        <div className="rounded-2xl py-10 text-center text-sm" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-3)" }}>
          {t("skus.empty")}
        </div>
      )}
      {pageRows.map((r) => (
        <button key={r.id} type="button" onClick={() => open(r)}
          className="text-left rounded-2xl p-4 min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[15px] font-medium leading-snug line-clamp-2" style={{ color: "var(--text-1)" }}>{r.name}</div>
              <div className="mt-0.5 font-mono text-xs" style={{ color: "var(--text-3)" }}>{r.sap || t("skus.codeless")}</div>
            </div>
            <div className="flex-shrink-0 text-sm">{cellOf(r, false)}</div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 text-[13px]" style={{ color: "var(--text-1)" }}>
            {[[t("admin.profiles.colCellOwner"), ownerOf(r)], [t("admin.profiles.colSupervisor"), <Person key="s" raw={r.sup} shown={r.supShown} pkey={r.supKey} />]].map(([label, v]) => (
              <div key={label} className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider mb-1" style={{ color: "var(--text-3)" }}>{label}</div>
                {v || <span style={{ color: "var(--text-4)" }}>—</span>}
              </div>
            ))}
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <Layout title={t("nav.skus")}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KPICard
          className="col-span-2"
          label={t("skus.kpiTotal")}
          icon={Package}
          color={dim ? "#94a3b8" : SKU_HUE}
          valueColor="var(--text-1)"
          size="lg"
          value={loading ? loadingVal : failed ? "—" : stats.total.toLocaleString("ru-RU")}
          sub={dim ? " " : fill(t("skus.kpiSub"), { cells: stats.cells, units: stats.units })}
        >
          <SplitBar parts={dim ? [] : split} height={8} />
          <SplitLegend className="mt-2" parts={dim ? split.map((p) => ({ ...p, text: "—" })) : split} />
        </KPICard>
        {gaps.map((k) => {
          const color = dim ? "#94a3b8" : k.value > 0 ? "#eab308" : "#22c55e";
          const sub = k.value > 0 ? fill(t("skus.kpiOf"), { p: pct(k.value) }) : t("cells.kpiAllSet");
          return (
            <KPICard key={k.key} label={k.label} icon={k.icon} color={color}
              valueColor={dim ? undefined : k.value > 0 ? "var(--status-warn)" : "var(--text-1)"}
              value={loading ? loadingVal : failed ? "—" : k.value} sub={dim ? " " : sub}
              pressable
              onValueClick={!dim && k.value > 0 ? () => { setSearch(""); setGap(k.key); } : undefined}>
              <Meter value={dim ? 0 : pct(k.value)} color={color} height={8} label={dim ? undefined : sub} />
            </KPICard>
          );
        })}
      </div>

      <TableCard
        wrap
        fixed
        minWidth={900}
        mobileUntil="md"
        mobile={mobile}
        mobileCards
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder={t("skus.searchPh")}
              className="max-md:w-full md:flex-1 md:min-w-[10rem] md:max-w-[20rem]" />
            <FilterPanel sections={sections} />
          </>
        }
      >
        <thead>
          <tr>
            <Th label={t("production.col.sapCode")} k="sap" sort={sort} onSort={onSort} cls="w-[13%]" />
            <Th label={t("skus.colSku")} k="name" sort={sort} onSort={onSort} cls="w-[33%]" />
            <Th label={t("skus.colCell")} k="cell" sort={sort} onSort={onSort} cls="w-[12%]" />
            <Th label={t("admin.profiles.colCellOwner")} k="owner" sort={sort} onSort={onSort} cls="w-[21%]" />
            <Th label={t("admin.profiles.colSupervisor")} k="sup" sort={sort} onSort={onSort} cls="w-[21%]" />
          </tr>
        </thead>
        <tbody>
          {loading && Array.from({ length: 10 }).map((_, i) => (
            <tr key={`sk-${i}`}>
              {Array.from({ length: 5 }).map((_, j) => (
                <td key={j} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>
              ))}
            </tr>
          ))}
          {!loading && pageRows.length === 0 && (
            <EmptyRow colSpan={5}>
              {failed ? failedBox : <span className="text-sm" style={{ color: "var(--text-3)" }}>{t("skus.empty")}</span>}
            </EmptyRow>
          )}
          {!loading && pageRows.map((r) => (
            <tr key={r.id} className="cursor-pointer" onClick={() => open(r)}>
              <td className="px-3 py-2 font-mono text-[13px] whitespace-nowrap" style={{ color: r.sap ? "var(--text-2)" : "var(--text-4)" }}>
                {r.sap || "—"}
              </td>
              <td className="px-3 py-2 truncate font-medium" style={{ color: "var(--text-1)" }} title={r.name}>{r.name}</td>
              <td className="px-3 py-2 whitespace-nowrap">{cellOf(r)}</td>
              <td className="px-3 py-2">{ownerOf(r)}</td>
              <td className="px-3 py-2"><Person raw={r.sup} shown={r.supShown} pkey={r.supKey} /></td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      <Pagination page={page} pageCount={pageCount} total={visible.length} pageSize={PAGE}
        onPage={(v) => setPageAt({ at: fkey, v })} />
    </Layout>
  );
}
