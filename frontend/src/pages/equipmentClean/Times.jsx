// «Uskunalar tozaligi» · «Raund vaqtlari» — the page's admins set when each
// round is taken (2026-12-09). A machine has three windows PER SHIFT; a shift
// without hours of its own follows the DEFAULT windows (`defaults` on the
// answer — `equipment_clean_day.DEFAULT_TIMES`, 2026-12-16). Tick machines
// and «Vaqt belgilash» sets one shift's windows on all of them at once; a tap
// on one machine's shift opens it alone. The server judges a window
// (`PUT /api/equipment-clean/times`, `check_times`): inside its shift, in
// order, never overlapping.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, ShieldCheck } from "lucide-react";
import Modal from "../../components/ui/Modal";
import Button from "../../components/ui/Button";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import TableCard, { Th, EmptyRow } from "../../components/ui/DataTable";
import SearchInput from "../../components/ui/SearchInput";
import Pagination from "../../components/ui/Pagination";
import CellLink from "../../components/ui/CellLink";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { useFactorySection, useFactoryIn } from "../../components/ui/FactorySelect";
import { inFactory } from "../../context/FactoryContext";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { latinFold } from "../../utils/latinCode";
import api from "../../utils/api";
import { fill } from "./ecText";
import { RoundTimesFields } from "./RoundTimes";
import { joinTimes, splitTimes, timesLine } from "./roundWindows";

const NONE = "none";
const PAGE = 50;
const unitOf = (r) => (r.unit == null ? NONE : String(r.unit));

export default function Times({ T, lead, toast }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const factorySection = useFactorySection();
  const factory = useFactoryIn();
  const [unitSel, setUnit] = useState("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const [edit, setEdit] = useState(null); // { ids, shift }
  const { data, isPending } = useQuery({
    queryKey: ["equipment-clean-machines"],
    queryFn: () => api.get("/api/equipment-clean/machines").then((r) => r.data),
  });
  const all = useMemo(() => data?.rows || [], [data]);
  const defaults = data?.defaults || {};

  const inPlant = useMemo(() => all.filter((r) => r.factory == null || inFactory(factory, r.factory)), [all, factory]);
  const unitOpts = useMemo(() => {
    const seen = new Map();
    for (const r of inPlant) seen.set(unitOf(r), r.unit == null ? T.noUnit : tl(r.brigadir || "") || T.noUnit);
    return [...seen].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [inPlant, tl, T]);
  const unit = unitOpts.some((o) => o.value === unitSel) ? unitSel : "";
  const rows = useMemo(() => {
    const q = latinFold(search.trim());
    return inPlant.filter((r) => (!unit || unitOf(r) === unit) && (!q || latinFold([
      tx(r.name), r.inv, ...(r.cells || []).map((c) => c.code),
    ].join(" ")).includes(q)));
  }, [inPlant, unit, search, tx]);

  const fkey = JSON.stringify([factory, unit, search]);
  const [pageAt, setPageAt] = useState({ at: fkey, v: 1 });
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pageAt.at === fkey ? pageAt.v : 1, pageCount);
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);

  // a tick survives a filter change only on a row still in sight
  const shown = new Set(rows.map((r) => r.id));
  const sel = [...picked].filter((id) => shown.has(id));
  const allOn = rows.length > 0 && sel.length === rows.length;
  const toggle = (id) => setPicked((cur) => {
    const out = new Set(cur);
    if (out.has(id)) out.delete(id); else out.add(id);
    return out;
  });
  const toggleAll = () => setPicked(allOn ? new Set() : new Set(rows.map((r) => r.id)));

  const sections = [
    ...(factorySection ? [factorySection] : []),
    {
      key: "unit", icon: ShieldCheck, label: T.fUnit, pinned: true,
      active: unit !== "", display: unitOpts.find((o) => o.value === unit)?.label || "",
      onClear: () => setUnit(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={unit} onChange={setUnit}
          opts={[{ value: "", label: t("filter.all") }, ...unitOpts]} />
      ),
    },
  ];

  // a machine's own windows in full ink; none of its own → the defaults, muted
  const shiftCell = (r, s) => {
    const text = r.times?.[s] || "";
    const std = defaults[s] || "";
    const shown = text ? timesLine(text) : std ? `${T.tm.std} · ${timesLine(std)}` : T.tm.allDay;
    const who = r.people?.[s];
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); setEdit({ ids: [r.id], shift: Number(s) }); }}
        title={[who ? tl(who) : null, text || !std ? shown : fill(T.tm.stdOf, { t: timesLine(std) })].filter(Boolean).join(" · ")}
        className="w-full flex items-center gap-1.5 min-w-0 text-left rounded-md px-1.5 py-1 -mx-1.5 hover:bg-[var(--bg-inner)]">
        <Clock size={12} className="flex-shrink-0" style={{ color: text ? "var(--brand-text)" : "var(--text-4)" }} aria-hidden />
        <span className="truncate text-[12px] tabular-nums" style={{ color: text ? "var(--text-1)" : "var(--text-3)" }}>
          {shown}
        </span>
      </button>
    );
  };
  const box = (on, onChange, label) => (
    <input type="checkbox" checked={on} onChange={onChange} onClick={(e) => e.stopPropagation()}
      aria-label={label} className="w-4 h-4 cursor-pointer" style={{ accentColor: "var(--brand)" }} />
  );

  const footer = (
    <div className="flex items-center gap-3">
      <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
        {sel.length} {fill(T.kOf, { n: rows.length })}
      </span>
      <Button size="lg" className="ml-auto" icon={Clock} disabled={!sel.length}
        onClick={() => setEdit({ ids: sel, shift: 1 })}>
        {sel.length ? fill(T.tm.setN, { n: sel.length }) : T.tm.set}
      </Button>
    </div>
  );

  const mobile = (
    <div className="grid gap-3">
      {!rows.length && !isPending && (
        <div className="rounded-2xl py-10 text-center text-sm" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-3)" }}>{T.noMatch}</div>
      )}
      {pageRows.map((r) => (
        <div key={r.id} className="rounded-2xl p-4 min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <label className="flex items-start gap-3 min-h-[24px]">
            <span className="pt-0.5">{box(picked.has(r.id), () => toggle(r.id), fill(T.tm.pickRow, { name: tx(r.name) }))}</span>
            <span className="min-w-0">
              <span className="block text-[15px] font-medium leading-snug" style={{ color: "var(--text-1)" }}>{tx(r.name)}</span>
              <span className="block text-xs font-mono" style={{ color: "var(--text-3)" }}>
                {[r.inv && `INV ${r.inv}`, (r.cells || []).map((c) => c.code).join(", ")].filter(Boolean).join(" · ")}
              </span>
            </span>
          </label>
          <div className="mt-3 space-y-1.5">
            {["1", "2"].map((s) => (
              <div key={s} className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-2 text-xs">
                <span style={{ color: "var(--text-3)" }}>{T.tm[`s${s}`]}</span>
                {shiftCell(r, s)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {lead}
        <FilterPanel sections={sections} />
      </div>
      {isPending ? (
        <SkeletonBlock className="h-[420px] w-full rounded-2xl" />
      ) : (
        <>
          <TableCard fixed minWidth={860} mobileUntil="md" mobile={mobile} mobileCards
            title={T.tabTimes} right={<span className="tabular-nums">{rows.length}</span>}
            toolbar={
              <SearchInput value={search} onChange={setSearch} placeholder={T.search}
                className="max-md:w-full md:flex-1 md:min-w-[12rem] md:max-w-[22rem]" />
            }
            footer={footer}>
            <thead>
              <tr>
                <Th cls="w-[44px]" label={box(allOn, toggleAll, allOn ? T.tm.pickNone : T.tm.pickAll)} />
                <Th label={T.col.name} cls="w-[28%]" />
                <Th label={T.col.inv} cls="w-[10%]" />
                <Th label={T.col.cell} cls="w-[10%]" />
                <Th label={T.tm.s1} cls="w-[26%]" />
                <Th label={T.tm.s2} cls="w-[26%]" />
              </tr>
            </thead>
            <tbody>
              {!rows.length && <EmptyRow colSpan={6}>{T.noMatch}</EmptyRow>}
              {pageRows.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => toggle(r.id)}>
                  <td className="px-3 py-2">{box(picked.has(r.id), () => toggle(r.id), fill(T.tm.pickRow, { name: tx(r.name) }))}</td>
                  <td className="px-3 py-2 truncate text-[13px] font-medium" title={tx(r.name)} style={{ color: "var(--text-1)" }}>{tx(r.name)}</td>
                  <td className="px-3 py-2 truncate font-mono text-[12px]" style={{ color: r.inv ? "var(--text-2)" : "var(--text-4)" }}>{r.inv || "—"}</td>
                  <td className="px-3 py-2 truncate font-mono text-[12px] font-semibold">
                    {r.cells?.length
                      ? r.cells.map((c, k) => <span key={c.code}>{k > 0 && ", "}<CellLink id={c.id}>{c.code}</CellLink></span>)
                      : <span style={{ color: "var(--text-4)" }}>—</span>}
                  </td>
                  <td className="px-3 py-1.5">{shiftCell(r, "1")}</td>
                  <td className="px-3 py-1.5">{shiftCell(r, "2")}</td>
                </tr>
              ))}
            </tbody>
          </TableCard>
          <Pagination page={page} pageCount={pageCount} total={rows.length} pageSize={PAGE}
            onPage={(v) => setPageAt({ at: fkey, v })} />
        </>
      )}
      {edit && (
        <TimesDialog T={T} edit={edit} rows={all} defaults={defaults} toast={toast}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            setPicked(new Set());
            qc.invalidateQueries({ queryKey: ["equipment-clean-machines"] });
            qc.invalidateQueries({ queryKey: ["equipment-clean"] });
          }} />
      )}
    </div>
  );
}

// The windows for one or many machines, both shifts in one dialog: opened on
// what the machines share (blank where they differ). Only a shift somebody
// EDITED is sent — a blank the dialog opened with never clears anything;
// clearing is «Standart vaqtga qaytarish» (the machines follow the defaults
// again), an edit like any other.
function TimesDialog({ T, edit, rows, defaults, toast, onClose, onSaved }) {
  const { tx } = useTranslit();
  const [shift, setShift] = useState(edit.shift);
  const picked = rows.filter((r) => edit.ids.includes(r.id));
  const common = (s) => {
    const vals = new Set(picked.map((r) => r.times?.[s] || ""));
    return vals.size === 1 ? [...vals][0] : "";
  };
  const [pairs, setPairs] = useState(() => ({ 1: splitTimes(common("1")), 2: splitTimes(common("2")) }));
  const [touched, setTouched] = useState(() => new Set());
  const [err, setErr] = useState(null);   // { shift, code }
  const [busy, setBusy] = useState(false);
  const put = (v) => {
    setPairs((p) => ({ ...p, [shift]: v }));
    setTouched((t) => new Set(t).add(shift));
    setErr(null);
  };

  const save = async () => {
    const send = [1, 2].filter((s) => touched.has(s)).map((s) => ({ s, value: joinTimes(pairs[s]) }));
    const half = send.find((x) => x.value == null);
    if (half) { setShift(half.s); setErr({ shift: half.s, code: "times_count" }); return; }
    setBusy(true);
    setErr(null);
    let changed = 0;
    for (const { s, value } of send) {
      try {
        const { data } = await api.put("/api/equipment-clean/times", { ids: edit.ids, shift: s, times: value });
        changed += data.changed || 0;
        setTouched((t) => { const o = new Set(t); o.delete(s); return o; });
      } catch (e) {
        const raw = e?.response?.data?.detail_raw;
        setShift(s);
        setErr({ shift: s, code: (raw && typeof raw === "object" && raw.code) || "other" });
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    toast?.(changed ? fill(T.tm.saved, { n: changed }) : T.tm.same, "success");
    onSaved();
  };

  const one = picked.length === 1;
  return (
    <Modal open onClose={onClose} title={T.tabTimes} maxWidth="max-w-md" dirty={touched.size > 0}
      subtitle={one ? tx(picked[0].name) : fill(T.tm.modalSub, { n: edit.ids.length })}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.tm.cancel}</Button>
        <Button loading={busy} disabled={busy || !touched.size} onClick={save}>{T.tm.save}</Button>
      </>}>
      <SegmentedToggle fill value={shift} onChange={setShift}
        options={[[1, T.tm.s1], [2, T.tm.s2]]} />
      <RoundTimesFields T={T} idPrefix={`rt-${shift}`} value={pairs[shift]} onChange={put}
        inherit={defaults?.[shift] || ""} />
      {err && (
        <p className="text-xs" role="alert" style={{ color: "var(--status-bad)" }}>
          {fill(T.shiftN, { s: err.shift })}: {T.tm.err[err.code] || T.tm.err.other}
        </p>
      )}
      <Button variant="ghost" size="sm"
        disabled={busy || (pairs[shift].flat().every((x) => !x) && (touched.has(shift) || picked.every((r) => !r.times?.[shift])))}
        onClick={() => put(splitTimes(""))}>
        {T.tm.clear}
      </Button>
    </Modal>
  );
}
