// The split BY CONTAINER TYPE (2026-12-01, the operator, on the brigadir-by-
// brigadir dialog: «change this split part too, make it easier for logistics
// to understand» — the admins' alone for its first hours, every logistics
// person's since that evening; the brigadir-by-brigadir `AssignModal` is gone).
//
// Logistics load ONE type at a time, and the old dialog is laid out one
// brigadir at a time: every card draws all the request's types, most of them
// greyed out at «Limit: 0», with the cell list open under each — seven
// brigadirs are several screens on a phone. Here:
//   • a TAB per container type (and «Jo'natishga»), each saying what of it is
//     still not given, or ✓;
//   • under it ONLY the brigadirs who can take that type — one row each: the
//     name, their limit, the count; a tap on the name unfolds its cells;
//   • «Jami beriladi» — ONE number for the type: change it («we have only 40»)
//     and it is shared across those brigadirs by their limits, the server's
//     own rule (`split` — whole when it covers them, in proportion when not);
//   • a shortfall that is only the limits' («nobody can take the rest») writes
//     its reason by itself (`LIMIT_REASON`); a number lowered by hand asks why.
//
// It posts the very `/assign` the old dialog posts, so every rule is the
// server's and the record is the same.
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Truck } from "lucide-react";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import FormField from "../ui/FormField";
import CountStepper from "../ui/CountStepper";
import SegmentedToggle from "../ui/SegmentedToggle";
import { SkeletonBlock } from "../ui/Skeleton";
import { useTranslit } from "../../utils/transliterate";
import { bolimLine } from "../../utils/bolim";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useFactory, factoryName } from "../../context/FactoryContext";
import {
  KEYS, ALL_KEYS, span, sum, fmt, errText, countsText, ReasonFields, reasonOk, TypeName, TYPE_COLORS,
  COUNT_GRID, CellList, cellBreakdown, cellSplit, shareOut,
} from "./flowUtil";

const DISPATCH = "_dispatch";

// `total` across brigadirs by what each may take — everybody whole when it
// covers them, cut in proportion when it does not (the server's `split`).
const shareByCaps = (total, caps) => (total >= caps.reduce((a, x) => a + x, 0) ? [...caps] : shareOut(total, caps));

export default function SplitByTypeModal({ t, r, onClose, onDone, onFail }) {
  const { tl, tx } = useTranslit();
  const { lang } = useLang();
  const { factories } = useFactory();
  const types = KEYS.filter((k) => r.lines[k] != null);         // the brigadirs' tabs: crates
  const allTypes = ALL_KEYS.filter((k) => r.lines[k] != null);  // everything the request carries
  const units = useQuery({
    queryKey: ["cflow-all-units"],
    queryFn: () => api.get("/api/container-flow/units").then((x) => x.data.units),
    staleTime: 10 * 60_000,
  });
  const hint = useQuery({
    queryKey: ["cflow-split-hint", r.id],
    queryFn: () => api.get(`/api/container-flow/requests/${r.id}/split-hint`).then((x) => x.data),
    staleTime: 0, refetchOnMount: "always",
  });
  const ready = hint.isSuccess && !hint.isFetching;
  const limits = hint.data?.limits;
  // a brigadir's approved EXTRA goes to that brigadir only, nothing to dispatch
  const extraReq = (hint.data?.extra_for ?? r.extra?.manager_id ?? null) != null;
  const capOf = (u, k) => Math.min(r.lines[k], limits?.[String(u)]?.left?.[k] ?? 0);

  // {unit: {type: n}} and the dispatch amount — the plan's own numbers
  // (`base`) until the person changes one (`edit`); «Hisobga qaytarish» drops
  // the edit, so the plan stands again
  const base = useMemo(() => ({
    counts: Object.fromEntries((hint.data?.rows ?? []).map((x) => [x.manager_id, { ...x.counts }])),
    lump: hint.data?.extra_for != null ? {} : { ...(hint.data?.dispatch ?? {}) },
  }), [hint.data]);
  const [edit, setEdit] = useState(null);
  const { counts, lump } = edit ?? base;
  const touched = edit != null;
  const setCounts = (fn) => setEdit((e) => { const c = e ?? base; return { ...c, counts: fn(c.counts) }; });
  const setLump = (fn) => setEdit((e) => { const c = e ?? base; return { ...c, lump: fn(c.lump) }; });

  const names = useMemo(() => {
    const m = new Map();
    for (const x of hint.data?.rows ?? []) m.set(x.manager_id, { name: x.unit, shift: x.shift });
    for (const u of units.data ?? []) m.set(u.id, { name: u.name, shift: u.shift, factory_id: u.factory_id });
    return m;
  }, [hint.data, units.data]);
  const manyPlants = new Set((units.data ?? []).map((u) => u.factory_id ?? null)).size > 1;
  const label = (u) => {
    const e = names.get(u);
    const f = manyPlants && e?.factory_id != null ? factories.find((x) => x.id === e.factory_id) : null;
    return { name: tl(e?.name) || `#${u}`, tail: `${e?.shift ? ` · S${e.shift}` : ""}${f ? ` · ${tx(factoryName(f, lang))}` : ""}` };
  };
  // who can take a type: a limit left for it, or a count already on it
  const unitsFor = (k) => {
    const ids = new Set(Object.keys(limits ?? {}).map(Number).filter((u) => capOf(u, k) > 0));
    for (const [u, c] of Object.entries(counts)) if (c?.[k] > 0) ids.add(Number(u));
    return [...ids].sort((a, b) => label(a).name.localeCompare(label(b).name) || a - b);
  };
  const rowsGiven = (k) => Object.values(counts).reduce((a, c) => a + (c?.[k] ?? 0), 0);
  const given = Object.fromEntries(allTypes.map((k) => [k, rowsGiven(k) + (lump[k] ?? 0)]));
  const room = (k) => Object.keys(limits ?? {}).reduce((a, u) => a + capOf(Number(u), k), 0);
  const notGiven = Object.fromEntries(allTypes.filter((k) => given[k] < r.lines[k]).map((k) => [k, r.lines[k] - given[k]]));
  const over = allTypes.some((k) => given[k] > r.lines[k]);
  const overLimit = types.some((k) => Object.entries(counts).some(([u, c]) => (c?.[k] ?? 0) > capOf(Number(u), k)));
  const anything = allTypes.some((k) => given[k] > 0);
  const short = anything && sum(notGiven) > 0;
  // the shortfall nobody chose: every type that is short is a crate whose
  // brigadirs are all at their limit — its reason is the server's «limit»
  const limitOnly = short && Object.keys(notGiven).every((k) => types.includes(k) && rowsGiven(k) >= room(k));
  const [reason, setReason] = useState(null);
  const [comment, setComment] = useState("");

  const tabs = [...types, ...(extraReq ? [] : [DISPATCH])];
  const [tab, setTab] = useState(null);
  const cur = tab ?? tabs[0];
  // «Yashik 56/62» — given of asked, never a bare «6»: a lone number on a tab
  // reads as «6 may go» as easily as «6 are missing» (the «qoldi 6» lesson)
  const badge = (k) => (!ready ? "" : given[k] === r.lines[k] ? " ✓" : ` ${fmt(given[k])}/${fmt(r.lines[k])}`);
  const dispatchKeys = allTypes.filter((k) => !types.includes(k));
  const dispatchBadge = () => {
    if (!ready || !dispatchKeys.length) return "";
    const asked = dispatchKeys.reduce((a, k) => a + r.lines[k], 0);
    const got = dispatchKeys.reduce((a, k) => a + Math.min(r.lines[k], lump[k] ?? 0), 0);
    return got === asked ? " ✓" : ` ${fmt(got)}/${fmt(asked)}`;
  };

  const setOne = (u, k, n) => setCounts((c) => ({ ...c, [u]: { ...(c[u] ?? {}), [k]: n ?? 0 } }));
  // «Jami beriladi»: the type's one number, shared across its brigadirs by their limits
  const setTotal = (k, n) => {
    const ids = Object.keys(limits ?? {}).map(Number).filter((u) => capOf(u, k) > 0);
    const got = shareByCaps(Math.max(0, n ?? 0), ids.map((u) => capOf(u, k)));
    setCounts((c) => {
      const out = { ...c };
      for (const u of Object.keys(out)) if (out[u]?.[k]) out[u] = { ...out[u], [k]: 0 };
      ids.forEach((u, i) => { out[u] = { ...(out[u] ?? {}), [k]: got[i] }; });
      return out;
    });
  };
  const [open, setOpen] = useState(() => new Set());       // the rows whose cells are unfolded
  const toggle = (u) => setOpen((s) => { const n = new Set(s); if (n.has(u)) n.delete(u); else n.add(u); return n; });

  const parts = Object.entries(counts)
    .map(([u, c]) => ({ manager_id: Number(u), counts: Object.fromEntries(types.filter((k) => c?.[k] > 0).map((k) => [k, c[k]])) }))
    .filter((p) => sum(p.counts) > 0);
  const lumpAny = sum(lump) > 0;
  const m = useMutation({
    mutationFn: () => api.post(`/api/container-flow/requests/${r.id}/assign`, {
      parts,
      ...(lumpAny ? { dispatch: Object.fromEntries(allTypes.filter((k) => lump[k] > 0).map((k) => [k, lump[k]])) } : {}),
      ...(short ? (limitOnly ? { reason: "limit" } : { reason, comment }) : {}),
    }),
    onSuccess: onDone, onError: onFail,
  });

  const cellEntry = (u) => hint.data?.cells?.[String(u)];
  // where a brigadir's containers of this type land, in one line: cell: count, then the rooms
  const whereLine = (u, k, n) => {
    const e = cellEntry(u);
    const got = cellSplit(e, k, n);
    const cells = Object.keys(got).length ? Object.keys(got) : (e?.names ?? []);
    const rooms = [...new Set(cells.map((c) => (e?.places?.[c] ? bolimLine(t, tx, lang, e.places[c]) : "")).filter(Boolean))];
    const split = Object.entries(got).map(([c, x]) => `${c}: ${fmt(x)}`).join(", ");
    return [split, rooms.join("; ")].filter(Boolean).join(" — ");
  };

  return (
    <Modal onClose={onClose} title={t("cflow.req.assign")}
      subtitle={`${span(r.hour)} · ${countsText(t, r.lines)}`}
      maxWidth="max-w-2xl"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button icon={<Check size={14} />} loading={m.isPending}
            disabled={!ready || (!parts.length && !lumpAny) || over || overLimit || (short && !limitOnly && !reasonOk(reason, comment))}
            onClick={() => m.mutate()}>
            {t("cflow.req.assignSend")}
          </Button>
        </>
      )}>
      <div className="flex flex-col gap-3">
        {/* the types, pinned: each tab says what of it is still not given */}
        <div className="sticky z-10 -mx-5 -mt-4 px-5 py-2.5"
          // a sticky box stops at its scroller's PADDING (Modal's body is py-4): -16px seats it flush
          style={{ top: -16, background: "var(--bg-card)", borderBottom: "1px solid var(--border)" }}>
          <SegmentedToggle asTabs fill value={cur} onChange={setTab}
            options={tabs.map((k) => (k === DISPATCH
              ? { value: k, label: <span className="inline-flex items-center gap-1"><Truck size={13} aria-hidden />{t("cflow.split.dispatch")}{dispatchBadge()}</span> }
              : { value: k, label: `${t(`cflow.ct.${k}`)}${badge(k)}` }))} />
        </div>

        {hint.isError ? (
          <p className="px-3 py-6 text-sm text-center" style={{ color: "var(--status-bad)" }}>{errText(t, hint.error)}</p>
        ) : cur === DISPATCH ? (
          <div className="rounded-xl p-3 flex flex-col gap-2.5"
            style={{ background: "color-mix(in srgb, #a855f7 7%, var(--bg-inner))", border: "1px solid color-mix(in srgb, #a855f7 35%, var(--border))" }}>
            <span className="text-xs" style={{ color: "var(--text-3)" }}>{t("cflow.split.dispatchHint")}</span>
            <div className={`${COUNT_GRID} gap-2.5`}>
              {allTypes.map((k) => (
                <FormField key={k} label={<TypeName t={t} k={k} />}>
                  <CountStepper min={0} max={r.lines[k]} value={lump[k] ?? null} placeholder="0" disabled={!ready}
                    onChange={(n) => setLump((c) => ({ ...c, [k]: n ?? 0 }))} />
                </FormField>
              ))}
            </div>
          </div>
        ) : (
          <TypePane {...{ t, r, k: cur, ready, ids: ready ? unitsFor(cur) : [], counts, capOf, label, setOne, setTotal,
            given: rowsGiven(cur), lumped: lump[cur] ?? 0, room: room(cur), whereLine, open, toggle, cellEntry,
            touched, onReset: () => setEdit(null) }} />
        )}

        {/* one line, always drawn: what the split leaves out and why */}
        {over ? <p className="text-xs" style={{ color: "var(--status-bad)" }}>{t("cflow.err.over_req")}</p>
          : short && !limitOnly ? <ReasonFields {...{ reason, setReason, comment, setComment, t }} />
          : (
            <p className="min-h-[34px] rounded-xl px-3 py-2 text-xs"
              style={{ background: limitOnly ? "#eab3081f" : "var(--bg-inner)", color: "var(--text-2)" }}>
              {limitOnly ? t("cflow.quick.short").replace("{x}", countsText(t, notGiven)) : t("cflow.split2.note")}
            </p>
          )}
      </div>
    </Modal>
  );
}

// One container type: its one number, then the brigadirs who can take it.
function TypePane({ t, r, k, ready, ids, counts, capOf, label, setOne, setTotal, given, lumped, room, whereLine, open, toggle, cellEntry, touched, onReset }) {
  const asked = r.lines[k];
  const left = asked - given - lumped;
  const hue = left < 0 ? "var(--status-bad)" : left > 0 ? "var(--status-warn)" : "var(--status-ok)";
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2.5"
        style={{ background: `color-mix(in srgb, ${TYPE_COLORS[k]} 9%, var(--bg-inner))`, border: `1px solid color-mix(in srgb, ${TYPE_COLORS[k]} 35%, var(--border))` }}>
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-2)" }}>{t("cflow.split2.total")}</span>
          <CountStepper min={0} max={Math.max(0, Math.min(asked - lumped, room))} value={ready ? given : null} placeholder="0"
            disabled={!ready || room === 0} aria-label={t("cflow.split2.total")} onChange={(n) => setTotal(k, n)} />
        </div>
        <span className="text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
          {t("cflow.split.chipAsked")} <b style={{ color: "var(--text-1)" }}>{fmt(asked)}</b>
          {ready && (
            <span className="font-semibold" style={{ color: hue }}>
              {left === 0 ? <Check size={13} className="inline ml-1.5 -mt-0.5" aria-label={t("cflow.split.allOut")} />
                : ` · ${(left > 0 ? t("cflow.split.notGiven") : t("cflow.split.overBy")).replace("{n}", fmt(Math.abs(left)))}`}
            </span>
          )}
        </span>
        {/* back to the system's numbers — its place is kept while nothing was changed, so the box never jumps */}
        <span className="basis-full flex items-center gap-2 min-h-[26px]">
          <span className="flex-1 min-w-0 text-[11px]" style={{ color: "var(--text-3)" }}>{t("cflow.split2.totalHint")}</span>
          <Button size="sm" variant="ghost" className={touched ? "" : "invisible"} tabIndex={touched ? 0 : -1} onClick={onReset}>
            {t("cflow.split.reset")}
          </Button>
        </span>
      </div>

      <div className="rounded-xl overflow-hidden" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
        {!ready ? [0, 1, 2].map((i) => <div key={i} className="px-3 py-3"><SkeletonBlock className="h-6 w-full" /></div>)
          : !ids.length ? (
            <p className="px-3 py-6 text-sm text-center" style={{ color: "var(--text-3)" }}>{t("cflow.split2.noUnits")}</p>
          ) : ids.map((u, i) => {
            const n = counts[u]?.[k] ?? 0;
            const cap = capOf(u, k);
            const past = n > cap;
            const { name, tail } = label(u);
            const where = whereLine(u, k, n);
            const isOpen = open.has(u);
            const e = cellEntry(u);
            return (
              <div key={u} style={{ borderTop: i ? "1px solid var(--border)" : "none" }}>
                {/* phone: the name on a line of its own, then where + the count;
                    md+: the name over where, the count beside both */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2">
                  <button type="button" aria-expanded={isOpen} onClick={() => toggle(u)}
                    className="press-none col-span-2 md:col-span-1 md:col-start-1 md:row-start-1 min-w-0 min-h-[32px] md:min-h-0 flex items-center gap-1.5 text-left">
                    <ChevronRight size={14} className="shrink-0 transition-transform" aria-hidden
                      style={{ color: "var(--text-3)", transform: isOpen ? "rotate(90deg)" : "none" }} />
                    <span className="min-w-0 truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>
                      {name}<span style={{ color: "var(--text-3)", fontWeight: 400 }}>{tail}</span>
                    </span>
                  </button>
                  <span className="min-w-0 truncate pl-5 text-xs md:col-start-1 md:row-start-2"
                    style={{ color: past ? "var(--status-bad)" : "var(--text-3)" }} title={where || undefined}>
                    {past ? t("cflow.lim.over").replace("{n}", fmt(cap)) : t("cflow.lim.max").replace("{n}", fmt(cap))}
                    {where && !past ? ` · ${where}` : ""}
                  </span>
                  <CountStepper className="md:col-start-2 md:row-start-1 md:row-span-2" min={0} max={cap} value={n} placeholder="0" invalid={past}
                    aria-label={`${name} — ${t(`cflow.ct.${k}`)}`} onChange={(v) => setOne(u, k, v)} />
                </div>
                {isOpen && (
                  <div className="px-3 pb-2.5">
                    <CellList t={t} cells={cellBreakdown(e, { [k]: n }, [k])} workshops={e?.workshops} places={e?.places} />
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </>
  );
}
